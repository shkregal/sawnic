package space.sawn.sawnic;

import android.content.*;
import android.net.*;
import android.security.keystore.*;
import android.util.Base64;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import static java.nio.charset.StandardCharsets.UTF_8;

final class Library {
    static volatile Library active;
    final Context context;
    final String server,user;
    private final String password;
    final File folder;
    final SharedPreferences prefs;
    final QueueStore queueStore;
    final PlayStore plays;
    private volatile boolean remembered;
    final DownloadQueue downloads=new DownloadQueue(this);
    final AudioOutput output=new AudioOutput();
    volatile Map<String,JSONObject> tracks = Collections.emptyMap();
    volatile boolean offline;
    private volatile boolean noSonic;
    private volatile long retrySonicAt;
    volatile JSONObject options;
    private static final String KEY = "sawnic.session";
    private static final SecureRandom rng = new SecureRandom();

    Library(Context context, JSONObject login) throws Exception {
        this.context = context.getApplicationContext();
        server = login.getString("server").trim().replaceAll("/+$","");
        user = login.getString("user").trim();
        password = login.getString("password");
        URI uri = new URI(server);
        boolean local = "127.0.0.1".equals(uri.getHost()) || "localhost".equals(uri.getHost());
        if (uri.getHost()==null || uri.getRawUserInfo()!=null || uri.getQuery()!=null ||
            uri.getFragment()!=null || user.isEmpty() || password.isEmpty() ||
            !("https".equals(uri.getScheme()) || (local && "http".equals(uri.getScheme()))))
            throw new IOException("address");
        String profile = digest("SHA-256",server+"\n"+user);
        folder = new File(context.getFilesDir(),profile);
        prefs = context.getSharedPreferences(profile,0);
        remembered=login.optBoolean("remember");
        cache=new CatalogCache(folder,remembered);
        queueStore=new QueueStore(folder);
        plays=new PlayStore(folder);
        options=SoundSettings.load(this);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException();
    }

    private static SecretKey sessionKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey)store.getKey(KEY,null);
        KeyGenerator generator = KeyGenerator.getInstance("AES","AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }
    static void remember(Context context, JSONObject login) throws Exception {
        SharedPreferences.Editor edit = context.getSharedPreferences("login",0).edit().clear();
        if (login!=null) {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, sessionKey());
            edit.putString("data",Base64.encodeToString(c.doFinal(login.toString().getBytes(UTF_8)),Base64.NO_WRAP));
            edit.putString("iv",Base64.encodeToString(c.getIV(),Base64.NO_WRAP));
        }
        if(!edit.commit())throw new IOException();
    }
    synchronized void rememberLogin(boolean enabled)throws Exception{
        synchronized(Library.class){
            if(active!=this)throw new IOException();
            remember(context,enabled?new JSONObject().put("server",server).put("user",user)
                .put("password",password).put("remember",true):null);
            remembered=enabled;
        }
        if(enabled){cache.enable();cache.write(catalog,metadata,revision,savedAt);}
        else cache.forget();
    }
    static synchronized Library current(Context context)throws Exception{
        if(active==null)active=restore(context);
        return active;
    }
    private static Library restore(Context context) throws Exception {
        SharedPreferences saved = context.getSharedPreferences("login",0);
        if(!saved.contains("data"))return null;
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,sessionKey(),new GCMParameterSpec(128,Base64.decode(saved.getString("iv",""),0)));
        return new Library(context,new JSONObject(new String(c.doFinal(Base64.decode(saved.getString("data",""),0)),UTF_8)));
    }
    private static String hex(byte[] bytes) {
        StringBuilder s = new StringBuilder();
        for(byte b:bytes)s.append(Integer.toHexString(256+(b&255)).substring(1));
        return s.toString();
    }
    private static String digest(String alg,String s)throws Exception{
        return hex(MessageDigest.getInstance(alg).digest(s.getBytes(UTF_8)));
    }
    private String params(String... args) throws Exception {
        byte[] bytes = new byte[16]; rng.nextBytes(bytes);
        String salt=hex(bytes);
        Uri.Builder b=new Uri.Builder().appendQueryParameter("u",user).appendQueryParameter("s",salt)
            .appendQueryParameter("t",digest("MD5",password+salt)).appendQueryParameter("c","Sawnic")
            .appendQueryParameter("v","1.16.1").appendQueryParameter("f","json");
        for(int i=0;i<args.length;i+=2)b.appendQueryParameter(args[i],args[i+1]);
        return b.build().getEncodedQuery();
    }
    private String endpoint(String route){return server+"/rest/"+route+".view";}
    private HttpURLConnection open(String url)throws Exception{
        return open(url,null);
    }
    private HttpURLConnection open(String url,Network network)throws Exception{
        URL target=new URL(url);
        HttpURLConnection conn=(HttpURLConnection)(network==null?target.openConnection():network.openConnection(target));
        conn.setConnectTimeout(6000);conn.setReadTimeout(20000);
        conn.setInstanceFollowRedirects(false);
        return conn;
    }
    private static byte[] read(InputStream input,int limit) throws IOException {
        try(InputStream in=input;ByteArrayOutputStream o=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int n;
            while((n=in.read(buf))!=-1){
                if(o.size()+n>limit)throw new IOException();
                o.write(buf,0,n);
            }
            return o.toByteArray();
        }
    }
    JSONObject api(String route,String... args)throws Exception{
        HttpURLConnection c=open(endpoint(route));
        if("scrobble".equals(route)){c.setConnectTimeout(3500);c.setReadTimeout(6000);}
        if("sawnicConnect".equals(route)){c.setConnectTimeout(3500);c.setReadTimeout(6500);}
        if("ping".equals(route)||"getSawnicCharts".equals(route)||"getSonicSimilarTracks".equals(route)){c.setConnectTimeout(3500);c.setReadTimeout(3500);}
        if("getSimilarSongs2".equals(route)){c.setConnectTimeout(3500);c.setReadTimeout(12000);}
        try{
            byte[] body=params(args).getBytes(UTF_8);
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");
            c.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=c.getOutputStream()){out.write(body);}
            int status=c.getResponseCode();
            if("getSonicSimilarTracks".equals(route)&&(status==404||status==405||status==501))noSonic=true;
            if(status==401||status==403)throw new IOException("login");
            if(status!=200)throw new IOException();
            JSONObject r=new JSONObject(new String(read(c.getInputStream(),16000000),UTF_8)).getJSONObject("subsonic-response");
            if(!"ok".equals(r.optString("status"))){
                JSONObject error=r.optJSONObject("error");
                int code=error==null?0:error.optInt("code");
                if(code==70&&"scrobble".equals(route))throw new IOException("missingTrack");
                throw new IOException(code==40||code==41||code==44?"login":"api");
            }
            return r;
        }finally{c.disconnect();}
    }
    Object charts(JSONArray ids,String period)throws Exception{
        if(!period.isEmpty()){
            if(ids.length()!=0||!Arrays.asList("7d","30d","all").contains(period))throw new IOException();
            return api("getSawnicCharts","period",period).getJSONObject("charts");
        }
        if(ids.length()>250)throw new IOException();
        String[] params=new String[ids.length()*2];
        for(int i=0;i<ids.length();i++){
            String id=ids.getString(i);
            if(id.isEmpty()||id.length()>512)throw new IOException();
            params[2*i]="id";
            params[2*i+1]=id;
        }
        return api("getSawnicCharts",params).getJSONObject("charts").getJSONArray("songs");
    }
    JSONArray artistImages()throws Exception{
        JSONArray pairs=new JSONArray();
        JSONObject artists=api("getArtists").optJSONObject("artists");
        JSONArray groups=artists==null?null:artists.optJSONArray("index");
        for(int i=0;groups!=null&&i<groups.length();i++){
            JSONArray entries=groups.getJSONObject(i).optJSONArray("artist");
            for(int j=0;entries!=null&&j<entries.length();j++){
                JSONObject a=entries.getJSONObject(j);
                if(a.isNull("id")||a.isNull("coverArt"))continue;
                String id=a.optString("id"),art=a.optString("coverArt");
                if(!id.isEmpty()&&!art.isEmpty())pairs.put(new JSONArray().put(id).put(art));
            }
        }
        return pairs;
    }
    // Use the song ID for AudioMuse, including the older Instant Mix route.
    List<String> discover(String id) throws Exception {
        Map<String,JSONObject> catalog=tracks;
        if(!connected()||!catalog.containsKey(id))return Collections.emptyList();
        List<String> matches=new ArrayList<>();
        for(String route:new String[]{"getSonicSimilarTracks","getSimilarSongs2"}){
            if(this!=active)break;
            boolean sonic=route.equals("getSonicSimilarTracks");
            if(sonic&&(noSonic||android.os.SystemClock.elapsedRealtime()<retrySonicAt))continue;
            try{
                JSONObject response=api(route,"id",id,"count","60");
                JSONObject group=sonic?response:response.optJSONObject("similarSongs2");
                JSONArray songs=group==null?null:group.optJSONArray(sonic?"sonicMatch":"song");
                if(songs==null)continue;
                for(int i=0;i<Math.min(songs.length(),60);i++){
                    JSONObject t=songs.optJSONObject(i);
                    if(sonic&&t!=null)t=t.optJSONObject("entry");
                    if(t==null)continue;
                    String remote=t.optString("id");
                    if(!remote.equals(id)&&catalog.containsKey(remote))matches.add(remote);
                }
                if(!matches.isEmpty())break;
            }catch(IOException e){
                if("login".equals(e.getMessage()))break;
                if(sonic)retrySonicAt=android.os.SystemClock.elapsedRealtime()+60000;
            }
        }
        return matches;
    }
    String share(String id)throws Exception{
        if(!tracks.containsKey(id)||offline)throw new IOException();
        JSONObject item=api("createShare","id",id,"expires",String.valueOf(System.currentTimeMillis()+7L*86400000),
            "downloadable","false").getJSONObject("shares").getJSONArray("share").getJSONObject(0);
        URI url=new URI(item.getString("url")),base=new URI(server);
        String key=item.getString("id");
        boolean local="http".equals(url.getScheme())&&url.getScheme().equals(base.getScheme())
            &&Objects.equals(url.getRawAuthority(),base.getRawAuthority());
        if((!local&&!"https".equals(url.getScheme()))||url.getHost()==null||url.getRawUserInfo()!=null
            ||url.getRawQuery()!=null||url.getFragment()!=null||key.isEmpty()||key.contains("/")
            ||!url.getRawPath().endsWith("/"+key))throw new IOException();
        return url.toASCIIString();
    }
    List<String> favorites(){
        JSONArray ids=metadata.optJSONArray("favIds");
        List<String> result=new ArrayList<>();
        if(ids!=null)for(int i=0;i<ids.length();i++)result.add(ids.optString(i));
        return result;
    }
    JSONArray lyrics(String id)throws Exception{
        JSONObject song=tracks.get(id);
        if(song==null||offline)throw new IOException();
        try{
            JSONObject list=api("getLyricsBySongId","id",id).optJSONObject("lyricsList");
            JSONArray lines=list==null?null:list.optJSONArray("structuredLyrics");
            if(lines!=null&&lines.length()>0)return lines;
        }catch(IOException e){
            if(!"api".equals(e.getMessage()))throw e;
        }
        try{
            JSONObject lyrics=api("getLyrics","artist",song.optString("artist"),"title",song.optString("name")).optJSONObject("lyrics");
            if(lyrics!=null&&!lyrics.isNull("value")){
                JSONObject line=new JSONObject().put("value",lyrics.optString("value"));
                return new JSONArray().put(new JSONObject().put("line",new JSONArray().put(line)));
            }
        }catch(IOException e){
            if(!"api".equals(e.getMessage()))throw e;
        }
        return new JSONArray();
    }
    private static JSONArray credits(JSONArray artists)throws JSONException{
        if(artists==null)return null;
        JSONArray result=new JSONArray();
        for(int i=0;i<artists.length();i++){
            JSONObject a=artists.optJSONObject(i);
            if(a==null||a.isNull("name")||a.optString("name").trim().isEmpty())continue;
            result.put(new JSONObject().put("name",a.getString("name").trim()).put("id",a.isNull("id")?null:a.optString("id")));
        }
        return result.length()>0?result:null;
    }
    private JSONObject track(JSONObject t)throws Exception{
        String id=t.getString("id");
        return new JSONObject().put("remote",id).put("name",t.optString("title",id))
            .put("artist",t.optString("artist","—")).put("artistKey",t.optString("artistId",null))
            .put("artists",credits(t.optJSONArray("artists"))).put("albumArtists",credits(t.optJSONArray("albumArtists")))
            .put("albumArtistId",t.isNull("albumArtistId")?null:t.optString("albumArtistId"))
            .put("albumArtist",t.isNull("albumArtist")?null:t.optString("albumArtist"))
            .put("albumId",t.isNull("albumId")?null:t.optString("albumId"))
            .put("album",t.optString("album","—")).put("albumKey",t.isNull("albumId")?null:t.optString("albumId"))
            .put("cover",t.optString("coverArt",t.optString("albumId",""))).put("genre",t.optString("genre",""))
            .put("moods",t.optJSONArray("moods")).put("bpm",t.optInt("bpm")>0?t.optInt("bpm"):null)
            .put("format",t.optString("suffix","")).put("bitRate",t.optInt("bitRate"))
            .put("seconds",t.optInt("duration")).put("number",t.optInt("track")).put("disc",t.optInt("discNumber"))
            .put("replayGain",t.optJSONObject("replayGain")).put("year",t.optInt("year")).put("played",t.optString("played","")).put("plays",t.optInt("playCount"))
            .put("added",t.optString("created","")).put("liked",t.isNull("starred")?"":t.optString("starred"));
    }
    File file(String id)throws Exception{return new File(folder,digest("SHA-256",id));}
    // Preserve the existing per-account preference. Album deduplication now
    // happens in the view so two songs from the same record stay in Tracks.
    JSONArray history(){
        try{return new JSONArray(prefs.getString("recentAlbums","[]"));}
        catch(JSONException e){return new JSONArray();}
    }
    void played(JSONObject song){
        String id=song.optString("remote");
        JSONArray before=history(),next=new JSONArray().put(id);
        if(id.equals(before.optString(0)))return;
        for(int i=0;i<before.length()&&next.length()<100;i++){
            String old=before.optString(i);
            if(!old.isEmpty()&&!old.equals(id))next.put(old);
        }
        prefs.edit().putString("recentAlbums",next.toString()).apply();
    }
    final CatalogCache cache;
    private Map<String,JSONObject> catalog=Collections.emptyMap();
    private volatile JSONObject metadata=new JSONObject();
    private String revision;
    private long savedAt;

    private String revision()throws Exception{
        JSONObject scan=null;
        try{scan=api("getScanStatus").optJSONObject("scanStatus");}
        catch(IOException e){if(!"api".equals(e.getMessage()))throw e;}
        if(scan!=null && scan.optBoolean("scanning"))return null;
        JSONArray signature=new JSONArray().put(scan==null?"":scan.optString("lastScan",""))
            .put(scan==null?-1:scan.optInt("count",-1));
        try{
            JSONObject data=api("getAlbumList2","type","newest","size","3").optJSONObject("albumList2");
            JSONArray albums=data==null?null:data.optJSONArray("album");
            if(albums!=null)for(int i=0;i<albums.length();i++){
                JSONObject a=albums.getJSONObject(i);
                signature.put(a.optString("id")).put(a.optString("created")).put(a.optInt("songCount"));
            }
        }catch(IOException e){if(!"api".equals(e.getMessage()))throw e;}
        // Enrich older caches on the first background refresh.
        return signature.put("track-quality-v1").toString();
    }

    private Map<String,JSONObject> songs()throws Exception{
        Map<String,JSONObject> result=new LinkedHashMap<>();
        for(int offset=0;;){
            JSONObject response=api("search3","query","","songCount","500","songOffset",""+offset,"artistCount","0","albumCount","0");
            JSONObject page=response.optJSONObject("searchResult3");
            JSONArray songs=page==null?null:page.optJSONArray("song");
            if(songs==null||songs.length()==0)break;
            int before=result.size();
            for(int i=0;i<songs.length();i++){
                JSONObject t=track(songs.getJSONObject(i));
                result.put(t.getString("remote"),t);
            }
            if(before==result.size())throw new IOException("api");
            offset+=songs.length();
        }
        if(result.isEmpty())throw new IOException("empty");
        return result;
    }

    private static JSONArray ids(JSONArray items)throws JSONException{
        JSONArray result=new JSONArray();
        if(items!=null)for(int i=0;i<items.length();i++)result.put(items.getJSONObject(i).getString("id"));
        return result;
    }

    private JSONObject playlistInfo(JSONObject list)throws JSONException{
        String owner=list.optString("owner");
        boolean readonly=list.optBoolean("readOnly")||list.optBoolean("readonly")||
            (!owner.isEmpty()&&!owner.equalsIgnoreCase(user));
        return new JSONObject().put("key",list.getString("id")).put("title",list.getString("name"))
            .put("count",list.optInt("songCount")).put("cover",list.optString("coverArt"))
            .put("changed",list.optString("changed"))
            .put("readonly",readonly);
    }

    private JSONObject editablePlaylist(String key,String title,String newName)throws Exception{
        if(key.isEmpty()||key.length()>512)throw new IOException("api");
        if(newName!=null&&(newName.isEmpty()||newName.length()>100||newName.equals(title)))
            throw new IOException("api");
        // Check the confirmed ID, name and ownership against current server data.
        JSONArray lists=api("getPlaylists").getJSONObject("playlists").optJSONArray("playlist");
        JSONObject current=null;
        if(lists!=null)for(int i=0;i<lists.length();i++){
            JSONObject list=lists.getJSONObject(i);
            if(key.equals(list.getString("id")))current=playlistInfo(list);
            else if(newName!=null&&newName.equalsIgnoreCase(list.getString("name").trim()))
                throw new IOException("duplicateList");
        }
        if(current==null||!title.equals(current.getString("title"))||current.getBoolean("readonly"))
            throw new IOException("changed");
        return current;
    }

    private synchronized void updateCachedPlaylist(String key,JSONObject updated)throws JSONException{
        // Keep the startup cache in sync even if the playlist endpoint is unavailable next time.
        JSONArray lists=metadata.optJSONArray("playlists");
        if(lists==null)return;
        for(int i=0;i<lists.length();i++){
            JSONObject list=lists.optJSONObject(i);
            if(list!=null&&key.equals(list.optString("key"))){
                if(updated==null)lists.remove(i);
                else lists.put(i,updated);
                cache.write(catalog,metadata,revision,savedAt);
                return;
            }
        }
        if(updated!=null){
            lists.put(updated);
            cache.write(catalog,metadata,revision,savedAt);
        }
    }

    JSONObject playlistChange(JSONObject change)throws Exception{
        if(offline)throw new IOException();
        String action=change.getString("action");
        if("delete".equals(action)){
            String key=change.getString("key");
            editablePlaylist(key,change.getString("name"),null);
            api("deletePlaylist","id",key);
            updateCachedPlaylist(key,null);
            return new JSONObject();
        }
        if("rename".equals(action)){
            String key=change.getString("key"),name=change.getString("name").trim();
            JSONObject list=editablePlaylist(key,change.getString("previousName"),name);
            api("updatePlaylist","playlistId",key,"name",name);
            list.put("title",name);
            updateCachedPlaylist(key,list);
            return list;
        }
        JSONArray songs=change.getJSONArray("ids");
        if(songs.length()>50)throw new IOException();
        for(int i=0;i<songs.length();i++){
            if(!tracks.containsKey(songs.getString(i)))throw new IOException();
        }
        if("create".equals(action)){
            String title=change.getString("name").trim();
            if(title.isEmpty()||title.length()>100)throw new IOException();
            // Repeated songId fields keep selection order in a single request.
            List<String> params=new ArrayList<>(Arrays.asList("name",title));
            for(int i=0;i<songs.length();i++){
                params.add("songId");
                params.add(songs.getString(i));
            }
            JSONObject created=api("createPlaylist",params.toArray(new String[0])).getJSONObject("playlist");
            JSONArray entries=created.optJSONArray("entry");
            JSONArray items=entries==null?songs:ids(entries);
            return playlistInfo(created).put("items",items).put("count",items.length());
        }
        if((!"add".equals(action)&&!"remove".equals(action))||songs.length()!=1)throw new IOException();
        String key=change.getString("key"),song=songs.getString(0);
        if(key.isEmpty()||key.length()>512)throw new IOException();
        JSONObject list=api("getPlaylist","id",key).getJSONObject("playlist");
        JSONObject info=playlistInfo(list);
        if(info.getBoolean("readonly")||!key.equals(info.getString("key")))throw new IOException();
        JSONArray items=ids(list.optJSONArray("entry"));
        info.put("items",items).put("count",items.length());
        if("remove".equals(action)){
            int at=change.getInt("position");
            if(change.optInt("expectedCount")!=items.length()||at<0||at>=items.length()
                ||!song.equals(items.getString(at)))throw new IOException("changed");
            api("updatePlaylist","playlistId",key,"songIndexToRemove",String.valueOf(at));
            items.remove(at);
            info.put("count",items.length());
            updateCachedPlaylist(key,playlistInfo(list).put("count",items.length()));
            return info;
        }
        for(int i=0;i<items.length();i++){
            if(song.equals(items.getString(i)))return info.put("duplicate",true);
        }
        api("updatePlaylist","playlistId",key,"songIdToAdd",song);
        items.put(song);
        updateCachedPlaylist(key,playlistInfo(list).put("count",items.length()));
        return info.put("count",items.length());
    }

    private JSONObject userData()throws Exception{
        JSONObject next=new JSONObject(metadata.toString());
        try{
            JSONObject stars=api("getStarred2").getJSONObject("starred2");
            next.put("starredAlbums",ids(stars.optJSONArray("album"))).put("favIds",ids(stars.optJSONArray("song")));
        }catch(Exception ignored){}
        try{
            JSONObject recent=api("getAlbumList2","type","recent","size","100").getJSONObject("albumList2");
            next.put("recentAlbums",ids(recent.optJSONArray("album")));
        }catch(Exception ignored){}
        try{
            JSONArray lists=api("getPlaylists").getJSONObject("playlists").optJSONArray("playlist");
            JSONArray playlists=new JSONArray();
            if(lists!=null)for(int i=0;i<lists.length();i++){
                JSONObject l=lists.getJSONObject(i);
                playlists.put(playlistInfo(l));
            }
            next.put("playlists",playlists);
        }catch(Exception ignored){}
        for(String key:new String[]{"playlists","starredAlbums","recentAlbums"})
            if(!next.has(key))next.put(key,new JSONArray());
        return next;
    }

    synchronized void clearCache()throws IOException{
        Files.deleteIfExists(cache.file.toPath());
        File[] covers=folder.listFiles((d,name)->name.matches("[a-f0-9]{64}[.]cover"));
        if(covers!=null)for(File f:covers)Files.deleteIfExists(f.toPath());
        catalog=Collections.emptyMap();
        metadata=new JSONObject();
        revision=null;
        savedAt=0;
    }

    synchronized JSONObject library(boolean restoring)throws Exception{
        if(restoring){
            if(!catalog.isEmpty())return view(false).put("cached",true);
            Map<String,JSONObject> saved=new LinkedHashMap<>();
            JSONObject header=cache.read(saved);
            if(header!=null){
                catalog=saved;
                metadata=header.getJSONObject("meta");
                revision=header.optString("revision",null);
                savedAt=header.getLong("savedAt");
                return view(false).put("cached",true);
            }
        }
        try{return refresh(true);}
        catch(Exception e){
            if(!restoring || "login".equals(e.getMessage()))throw e;
            return view(true);
        }
    }

    synchronized JSONObject refresh(boolean force)throws Exception{
        String stamp=revision();
        if(stamp==null && !catalog.isEmpty())return null;
        long now=System.currentTimeMillis();
        boolean reload=force || catalog.isEmpty() || !Objects.equals(stamp,revision)
            || (stamp!=null && new JSONArray(stamp).getString(0).isEmpty() && now-savedAt>=86400000L);
        Map<String,JSONObject> next=reload?songs():catalog;
        JSONObject meta=userData();
        if(!reload && !offline && meta.toString().equals(metadata.toString()))return null;
        long time=reload?now:savedAt;
        cache.write(next,meta,stamp,time);
        catalog=next;metadata=meta;revision=stamp;savedAt=time;
        return view(false);
    }

    private JSONObject view(boolean disconnected)throws Exception{
        Map<String,JSONObject> result=catalog;
        JSONArray saved=new JSONArray();
        File[] files=folder.listFiles((d,name)->name.endsWith(".json"));
        if(files!=null)for(File f:files)try{
            JSONObject t=new JSONObject(new String(Files.readAllBytes(f.toPath()),UTF_8));
            String id=t.getString("remote");
            if(file(id).length()>0){
                if(!result.containsKey(id)){
                    if(result==catalog)result=new LinkedHashMap<>(catalog);
                    result.put(id,t);
                }
                saved.put(id);
            }
        }catch(Exception ignored){}
        if(result.isEmpty())throw new IOException(disconnected?"offline":"empty");
        downloads.initialize(saved);
        tracks=result;offline=disconnected;
        return new JSONObject(metadata.toString()).put("user",user).put("server",server).put("remember",remembered)
            .put("downloads",saved).put("offline",offline).put("localHistory",history())
            .put("tracks",new JSONArray(result.values()))
            .put("options",options)
            .put("showRecentAlbums",prefs.getBoolean("showRecentAlbums",false))
            .put("wifi",prefs.getInt("wifi",0)).put("cell",prefs.getInt("cell",128));
    }
    boolean connected(){
        return !offline && context.getSystemService(ConnectivityManager.class).getActiveNetwork()!=null;
    }
    String stream(String id,boolean fallback,JSONObject info)throws Exception{
        File local=file(id);
        if(!fallback&&local.length()>0){
            info.put("downloadedMp3",true).put("bytes",local.length());
            return local.getAbsolutePath();
        }
        ConnectivityManager manager=context.getSystemService(ConnectivityManager.class);
        NetworkCapabilities caps=manager.getNetworkCapabilities(manager.getActiveNetwork());
        boolean wifi=caps!=null && (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
        int rate=prefs.getInt(wifi?"wifi":"cell",wifi?0:128);
        if(fallback&&rate==0)rate=320;
        info.put("limit",rate);
        return endpoint("stream")+"?"+(rate>0?params("id",id,"format","mp3","maxBitRate",""+rate):params("id",id,"format","raw"));
    }
    // Pin offline transfers to the checked network, including during handover.
    Network downloadNetwork(){
        ConnectivityManager manager=context.getSystemService(ConnectivityManager.class);
        Network network=manager.getActiveNetwork();
        if(network==null)return null;
        NetworkCapabilities caps=manager.getNetworkCapabilities(network);
        if(caps==null)return null;
        boolean wifi=!caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) &&
            (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
        return wifi||options.optBoolean("mobileDownloads",false)?network:null;
    }
    void removeDownload(String id)throws Exception{
        File audio=file(id);
        Files.deleteIfExists(audio.toPath());
        Files.deleteIfExists(new File(audio+".json").toPath());
    }
    void download(String id,java.util.function.BooleanSupplier pending)throws Exception{
        JSONObject t=tracks.get(id);
        if(t==null)throw new IOException();
        File audio=file(id),meta=new File(audio+".json"),part=new File(audio+".part");
        if(!pending.getAsBoolean())return;
        Network network=downloadNetwork();
        if(network==null)throw new IOException("downloadNetwork");
        HttpURLConnection c=open(endpoint("stream")+"?"+params("id",id,"format","mp3","maxBitRate","320"),network);
        try{
            if(c.getResponseCode()!=200||c.getContentType()==null||!c.getContentType().matches("(?i)(audio/.*|application/(ogg|octet-stream).*|video/mp4.*)"))throw new IOException();
            try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(part)){
                byte[] b=new byte[65536];int n;
                long checkAt=0;
                while((n=in.read(b))!=-1){
                    if(!pending.getAsBoolean())return;
                    long now=android.os.SystemClock.elapsedRealtime();
                    if(now>=checkAt){
                        if(!network.equals(downloadNetwork()))throw new IOException("downloadNetwork");
                        checkAt=now+250;
                    }
                    out.write(b,0,n);
                }
            }
            if(part.length()==0||(c.getContentLengthLong()>0&&part.length()!=c.getContentLengthLong()))throw new IOException();
            synchronized(downloads){
                if(!pending.getAsBoolean())return;
                if(!network.equals(downloadNetwork()))throw new IOException("downloadNetwork");
                Files.write(meta.toPath(),t.toString().getBytes(UTF_8));
                Files.move(part.toPath(),audio.toPath(),StandardCopyOption.REPLACE_EXISTING);
                downloads.finish(id,true);
            }
            String key=t.optString("cover");
            if(!key.isEmpty())try{
                File art=new File(folder,digest("SHA-256",key)+".cover");
                if(!art.exists()&&network.equals(downloadNetwork()))Files.write(art.toPath(),cover(key,440,network));
            }catch(Exception ignored){}
        }catch(IOException e){
            if(!network.equals(downloadNetwork()))throw new IOException("downloadNetwork",e);
            throw e;
        }finally{c.disconnect();part.delete();}
    }
    byte[] cover(String id)throws Exception{return cover(id,440,null);}
    byte[] cover(String id,int size,Network network)throws Exception{
        if(id.isEmpty())throw new IOException();
        File art=new File(folder,digest("SHA-256",id)+".cover");
        if(size==440&&art.length()>0)return Files.readAllBytes(art.toPath());
        if(offline)throw new IOException();
        HttpURLConnection c=open(endpoint("getCoverArt")+"?"+params("id",id,"size",String.valueOf(size)),network);
        try{
            if(c.getResponseCode()!=200||c.getContentType()==null||!c.getContentType().startsWith("image/"))throw new IOException();
            return read(c.getInputStream(),4000000);
        }finally{c.disconnect();}
    }
}
