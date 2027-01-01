package space.sawn.sawnic;

import android.app.job.*;
import android.content.*;
import android.net.*;
import android.os.*;
import java.io.IOException;
import java.util.*;
import org.json.*;

// One durable batch per server/user. The completed audio + metadata pairs are
// the checkpoint, so a process restart never requires rewriting the whole list
// for every song or downloading finished tracks again.
final class DownloadQueue {
    static final int JOB=58;
    private static final String KEY="pendingDownloads";
    private final Library lib;
    private final LinkedHashMap<String,String> waiting=new LinkedHashMap<>();
    private final Set<String> saved=java.util.concurrent.ConcurrentHashMap.newKeySet();
    private long audioBytes=-1;
    private boolean loaded,failed;
    private long revision;

    DownloadQueue(Library lib){this.lib=lib;}

    synchronized void initialize(JSONArray files)throws JSONException{
        if(loaded)return;
        for(int i=0;i<files.length();i++)saved.add(files.getString(i));
        JSONObject batch=new JSONObject(lib.prefs.getString(KEY,"{}"));
        for(Iterator<String> it=batch.keys();it.hasNext();){
            String id=it.next();
            if(!saved.contains(id))waiting.put(id,batch.getString(id));
        }
        loaded=true;
    }

    private void persist()throws IOException{
        SharedPreferences.Editor edit=lib.prefs.edit();
        if(waiting.isEmpty())edit.remove(KEY);
        else edit.putString(KEY,new JSONObject(waiting).toString());
        if(!edit.commit())throw new IOException();
    }

    synchronized long bytes()throws Exception{
        if(audioBytes<0){
            long size=0;
            for(String id:saved)size+=lib.file(id).length();
            audioBytes=size;
        }
        return audioBytes;
    }
    boolean has(String id){return saved.contains(id);}

    synchronized JSONObject command(JSONObject args)throws Exception{
        if(lib!=Library.active)throw new IOException();
        String kind=args.optString("kind","status");
        if("clear".equals(kind)){
            clear();
            revision++;
            failed=false;
            audioBytes=-1;
            for(Iterator<String> it=saved.iterator();it.hasNext();){
                try{lib.removeDownload(it.next());it.remove();}
                catch(Exception e){failed=true;}
            }
        }else if("status".equals(kind)){
            if(args.optLong("revision",-1)==revision)return null;
        }else{
            JSONArray ids=args.getJSONArray("ids");
            Set<String> requested=new LinkedHashSet<>();
            for(int i=0;i<ids.length();i++){
                String id=ids.getString(i);
                if(lib.tracks.containsKey(id))requested.add(id);
            }
            if("auto".equals(kind)&&requested.isEmpty()&&!waiting.containsValue("auto"))return null;
            if("remove".equals(kind)){
                audioBytes=-1;
                for(String id:requested){
                    waiting.remove(id);
                    lib.removeDownload(id);
                    saved.remove(id);
                }
            }else if("auto".equals(kind)||"manual".equals(kind)){
                // Reconcile favorites and followed playlists together without canceling a manual batch.
                if("auto".equals(kind))waiting.entrySet().removeIf(e->
                    "auto".equals(e.getValue())&&!requested.contains(e.getKey()));
                for(String id:requested)if(!saved.contains(id)){
                    if("manual".equals(kind))waiting.put(id,kind);
                    else waiting.putIfAbsent(id,kind);
                }
            }else throw new IOException();
            revision++;
            persist();
            schedule("manual".equals(kind)||args.optBoolean("userInitiated"),false);
        }
        JSONObject state=new JSONObject().put("revision",revision).put("saved",new JSONArray(saved))
            .put("pending",new JSONArray(waiting.keySet())).put("failed",failed);
        failed=false;
        return state;
    }

    synchronized void schedule(boolean manual,boolean replace){
        if(lib!=Library.active)return;
        JobScheduler scheduler=lib.context.getSystemService(JobScheduler.class);
        JobInfo previous=scheduler.getPendingJob(JOB);
        if(waiting.isEmpty()){
            if(previous!=null)scheduler.cancel(JOB);
            return;
        }
        if(previous!=null&&!replace&&lib.folder.getName().equals(previous.getExtras().getString("account")))return;
        PersistableBundle extras=new PersistableBundle();
        extras.putString("account",lib.folder.getName());
        JobInfo.Builder job=new JobInfo.Builder(JOB,new ComponentName(lib.context,DownloadService.class))
            .setExtras(extras);
        if(lib.options.optBoolean("mobileDownloads"))job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
        else if(Build.VERSION.SDK_INT>=28){
            job.setRequiredNetwork(new NetworkRequest.Builder()
                .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET).build());
        }else job.setRequiredNetworkType(JobInfo.NETWORK_TYPE_UNMETERED);

        // Only a gesture in the visible UI qualifies for a user-initiated job.
        // Fall back to an ordinary constrained job if Android denies priority.
        if(Build.VERSION.SDK_INT>=31){
            try{
                if(manual&&Build.VERSION.SDK_INT>=34)job.setUserInitiated(true);
                else job.setExpedited(true);
                if(scheduler.schedule(job.build())==JobScheduler.RESULT_SUCCESS)return;
            }catch(IllegalStateException|SecurityException|IllegalArgumentException ignored){}
            if(Build.VERSION.SDK_INT>=34)job.setUserInitiated(false);
            job.setExpedited(false);
        }
        if(scheduler.schedule(job.build())!=JobScheduler.RESULT_SUCCESS){
            failed=true;
            revision++;
        }
    }

    synchronized String next(){return waiting.isEmpty()?null:waiting.keySet().iterator().next();}
    synchronized boolean pending(String id){return lib==Library.active&&waiting.containsKey(id);}

    synchronized void finish(String id,boolean ok)throws IOException{
        if(!pending(id))return;
        if(ok&&saved.add(id)){
            if(audioBytes>=0)try{audioBytes+=lib.file(id).length();}
            catch(Exception e){audioBytes=-1;}
        }
        else if(!ok)failed=true;
        waiting.remove(id);
        revision++;
        if(waiting.isEmpty()||!ok)persist();
    }

    synchronized void clear()throws IOException{
        lib.context.getSystemService(JobScheduler.class).cancel(JOB);
        waiting.clear();
        persist();
    }
}
