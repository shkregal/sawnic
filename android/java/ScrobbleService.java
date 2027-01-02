package space.sawn.sawnic;

import android.app.job.*;
import android.content.ComponentName;
import android.net.ConnectivityManager;
import android.os.*;
import java.io.IOException;
import java.util.concurrent.*;

// Deliver plays immediately when possible. JobScheduler handles reconnection
// even when the WebView and player are no longer running.
public final class ScrobbleService extends JobService {
    private static final int JOB=59;
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile JobParameters current;

    static void count(Library lib,String id){
        long time=System.currentTimeMillis();
        // Keep the durable write ordered before the reported playback cursor.
        QueueStore.io.execute(()->{
            try{
                lib.plays.add(id,time);
                flush(lib);
            }catch(IOException full){
                // If local storage is unavailable, still try the live server.
                worker.execute(()->{
                    try{submit(lib,id,time);}catch(Exception ignored){}
                });
            }
        });
    }

    private static boolean submit(Library lib,String id,long time)throws Exception{
        if(lib!=Library.active ||
            lib.context.getSystemService(ConnectivityManager.class).getActiveNetwork()==null)return false;
        try{
            lib.api("scrobble","id",id,"submission","true","time",String.valueOf(time));
        }catch(IOException e){
            if(!"missingTrack".equals(e.getMessage()))throw e;
        }
        return true;
    }

    static void flush(Library lib){
        worker.execute(()->{
            if(lib!=Library.active)return;
            try{
                if(lib.plays.drain((id,time)->submit(lib,id,time)))return;
            }catch(Exception ignored){}
            synchronized(Library.class){
                if(lib!=Library.active)return;
                JobScheduler scheduler=lib.context.getSystemService(JobScheduler.class);
                if(scheduler.getPendingJob(JOB)==null){
                    JobInfo job=new JobInfo.Builder(JOB,new ComponentName(lib.context,ScrobbleService.class))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setBackoffCriteria(30000,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build();
                    scheduler.schedule(job);
                }
            }
        });
    }

    static void cancel(Library lib){
        lib.context.getSystemService(JobScheduler.class).cancel(JOB);
    }

    @Override public boolean onStartJob(JobParameters job){
        current=job;
        worker.execute(()->{
            boolean complete=false;
            try{
                Library lib=Library.current(this);
                complete=lib==null||lib.plays.drain((id,time)->current==job&&submit(lib,id,time));
            }catch(Exception ignored){}
            final boolean retry=!complete;
            new Handler(Looper.getMainLooper()).post(()->{
                if(current==job){
                    current=null;
                    jobFinished(job,retry);
                }
            });
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters job){
        if(current==job)current=null;
        return true;
    }
}
