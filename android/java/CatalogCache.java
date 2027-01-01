package space.sawn.sawnic;

import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.*;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

// Private per-account metadata only. Downloaded audio has its own lifecycle.
final class CatalogCache {
    final File file;
    private volatile boolean enabled;
    CatalogCache(File folder,boolean enabled){
        this.file=new File(folder,"catalog-v1");
        this.enabled=enabled;
    }

    synchronized void enable(){enabled=true;}

    synchronized void forget(){
        enabled=false;
        file.delete();
    }

    JSONObject read(Map<String,JSONObject> songs){
        if(!enabled)return null;
        try(BufferedReader in=Files.newBufferedReader(file.toPath(),UTF_8)){
            JSONObject header=new JSONObject(in.readLine());
            int count=header.getInt("count");
            header.getLong("savedAt");
            header.getJSONObject("meta").getJSONArray("playlists");
            for(String line;(line=in.readLine())!=null;){
                JSONObject t=new JSONObject(line);
                songs.put(t.getString("remote"),t);
            }
            if(count>0 && songs.size()==count)return header;
        }catch(Exception ignored){}
        songs.clear();
        return null;
    }

    void write(Map<String,JSONObject> songs,JSONObject meta,String revision,long savedAt){
        if(!enabled || songs.isEmpty())return;
        File tmp=null;
        try{
            tmp=File.createTempFile("catalog-", ".tmp", file.getParentFile());
            try(BufferedWriter out=Files.newBufferedWriter(tmp.toPath(),UTF_8)){
                out.write(new JSONObject().put("count",songs.size()).put("meta",meta)
                    .put("revision",revision).put("savedAt",savedAt).toString());
                out.newLine();
                for(JSONObject t:songs.values()){
                    out.write(t.toString());
                    out.newLine();
                }
            }
            synchronized(this){
                if(enabled)Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            }
        }catch(Exception ignored){
            // A failed cache write must leave the previous complete snapshot usable.
        }finally{if(tmp!=null)tmp.delete();}
    }
}
