package space.sawn.sawnic;

import android.app.*;
import android.app.job.*;
import android.os.*;
import java.util.Locale;
import java.util.concurrent.*;

// The WebView only submits batches and observes progress. Android owns the
// network constraint and can restart this worker without launching an Activity.
public final class DownloadService extends JobService {
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile JobParameters current;

    @Override public boolean onStartJob(JobParameters job){
        current=job;
        if(Build.VERSION.SDK_INT>=34&&job.isUserInitiatedJob()){
            boolean ru="ru".equals(Locale.getDefault().getLanguage());
            String label=ru?"Скачивание музыки":"Downloading music";
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel("downloads",label,NotificationManager.IMPORTANCE_LOW));
            Notification notice=new Notification.Builder(this,"downloads")
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(label).setOngoing(true).setOnlyAlertOnce(true)
                .setContentIntent(PendingIntent.getActivity(this,0,
                    new android.content.Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE))
                .build();
            setNotification(job,DownloadQueue.JOB,notice,JOB_END_NOTIFICATION_POLICY_REMOVE);
        }
        worker.execute(()->{
            boolean retry;
            try{retry=runBatch(job);}
            catch(Exception e){retry=true;}
            boolean reschedule=retry;
            new Handler(getMainLooper()).post(()->{
                if(current!=job)return;
                current=null;
                jobFinished(job,reschedule);
                // A new batch may have arrived after the worker saw an empty queue.
                Library lib=Library.active;
                if(!reschedule&&lib!=null)worker.execute(()->{
                    if(lib.downloads.next()!=null)lib.downloads.schedule(false,true);
                });
            });
        });
        return true;
    }

    private boolean runBatch(JobParameters job)throws Exception{
        Library lib=Library.current(this);
        if(lib==null||!lib.folder.getName().equals(job.getExtras().getString("account")))return false;
        if(lib.tracks.isEmpty()||lib.offline)lib.library(true);
        if(lib.offline)return true;
        DownloadQueue queue=lib.downloads;
        while(current==job&&Library.active==lib){
            String id=queue.next();
            if(id==null)return false;
            if(lib.downloadNetwork()==null)return true;
            try{
                lib.download(id,()->current==job&&queue.pending(id));
            }catch(Exception e){
                if(!queue.pending(id))continue;
                if(current!=job||"downloadNetwork".equals(e.getMessage()))return true;
                queue.finish(id,false);
            }
        }
        return false;
    }

    @Override public boolean onStopJob(JobParameters job){
        if(current==job)current=null;
        return true;
    }
}
