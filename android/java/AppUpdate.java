package space.sawn.sawnic;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.database.*;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.Arrays;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

// Only a verified APK is exposed, through a temporary read grant to Android's installer.
public final class AppUpdate extends ContentProvider {
    private static final String REPO="shkregal/sawnic";
    private static final String MIME="application/vnd.android.package-archive";
    private static final Uri APK=Uri.parse("content://space.sawn.sawnic.update/Sawnic.apk");
    private static final int MAX_BYTES=64*1024*1024;
    private static File file(Context context){return new File(context.getCacheDir(),"update.apk");}
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return APK.equals(uri)?MIME:null;}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        if(!APK.equals(uri)||!"r".equals(mode))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri uri,String[] columns,String where,String[] args,String sort){
        if(!APK.equals(uri))return null;
        if(columns==null)columns=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor cursor=new MatrixCursor(columns);
        MatrixCursor.RowBuilder row=cursor.newRow();
        for(String key:columns){
            if(OpenableColumns.SIZE.equals(key))row.add(file(getContext()).length());
            else if(OpenableColumns.DISPLAY_NAME.equals(key))row.add("Sawnic.apk");
            else row.add(null);
        }
        return cursor;
    }
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}

    private static void fetch(String address,OutputStream out,long limit)throws Exception{
        URL url=new URL(address);
        for(int hops=0;hops<5;hops++){
            String host=url.getHost();
            if(!"https".equals(url.getProtocol()) || !(host.equals("github.com") ||
                host.equals("api.github.com") || host.endsWith(".githubusercontent.com")))
                throw new IOException("redirect");
            HttpURLConnection c=(HttpURLConnection)url.openConnection();
            try{
                c.setConnectTimeout(8000);
                c.setReadTimeout(15000);
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("User-Agent","Sawnic-Android");
                int code=c.getResponseCode();
                if(code>=300 && code<400){
                    url=new URL(url,c.getHeaderField("Location"));
                    continue;
                }
                if(code==404 && host.equals("api.github.com"))return;
                if(code!=200 || c.getContentLengthLong()>limit)throw new IOException();
                try(InputStream in=c.getInputStream()){
                    byte[] buf=new byte[16384];
                    for(int n;(n=in.read(buf))!=-1;){
                        if((limit-=n)<0)throw new IOException();
                        out.write(buf,0,n);
                    }
                }
                return;
            }finally{c.disconnect();}
        }
        throw new IOException();
    }

    static final class Release {
        final String tag,version,digest,name,body;
        final long size;
        Release(String tag,JSONObject asset,String body)throws Exception{
            this.tag=tag;
            this.body=body.substring(0,Math.min(body.length(),16384));
            version=tag.substring(1);
            name="Sawnic-"+version+"-Android.apk";
            digest=asset.getString("digest");
            size=asset.getLong("size");
            if(!name.equals(asset.getString("name")) || !digest.matches("sha256:[0-9a-f]{64}")
                || size<=0 || size>MAX_BYTES)throw new IOException();
        }
        void download(Context context)throws Exception{
            File tmp=File.createTempFile("update-", ".apk",context.getCacheDir());
            try{
                MessageDigest hash=MessageDigest.getInstance("SHA-256");
                try(OutputStream out=new java.security.DigestOutputStream(new FileOutputStream(tmp),hash)){
                    fetch("https://github.com/"+REPO+"/releases/download/"+tag+"/"+name,out,size);
                }
                StringBuilder hex=new StringBuilder("sha256:");
                for(byte b:hash.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
                if(tmp.length()!=size||!digest.equals(hex.toString()))throw new IOException();
                PackageManager pm=context.getPackageManager();
                PackageInfo installed=pm.getPackageInfo(context.getPackageName(),PackageManager.GET_SIGNATURES);
                PackageInfo next=pm.getPackageArchiveInfo(tmp.getAbsolutePath(),PackageManager.GET_SIGNATURES);
                if(next==null||!installed.packageName.equals(next.packageName)||!version.equals(next.versionName)
                    || next.versionCode<=installed.versionCode || installed.signatures==null ||
                    installed.signatures.length==0 || !Arrays.equals(installed.signatures,next.signatures))
                    throw new IOException("package");
                Files.move(tmp.toPath(),file(context).toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            }finally{tmp.delete();}
        }
    }

    static Release latest()throws Exception{
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        fetch("https://api.github.com/repos/"+REPO+"/releases/latest",data,2*1024*1024);
        if(data.size()==0)return null;
        JSONObject release=new JSONObject(data.toString(UTF_8.name()));
        String tag=release.getString("tag_name");
        if(release.optBoolean("draft")||release.optBoolean("prerelease")||
            !tag.matches("v[0-9]{1,9}[.][0-9]{1,9}[.][0-9]{1,9}"))return null;
        JSONArray assets=release.getJSONArray("assets");
        for(int i=0;i<assets.length();i++){
            JSONObject asset=assets.getJSONObject(i);
            if(("Sawnic-"+tag.substring(1)+"-Android.apk").equals(asset.getString("name")))
                return new Release(tag,asset,release.optString("body",""));
        }
        return null;
    }

    static void install(Activity activity){
        activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(APK,MIME)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
    }
}
