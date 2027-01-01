package space.sawn.sawnic;

import android.app.*;
import android.content.*;
import android.graphics.Bitmap;
import android.media.*;
import android.media.session.*;
import android.os.*;
import java.io.IOException;
import java.util.Arrays;
import java.util.concurrent.*;
import org.json.*;

// A controller only. Never open a stream, request audio focus, or modify the
// phone's saved queue. The service owns the watch even when WebView is paused.
public final class RemotePlayback extends Service {
    private static final int NOTE=42;
    private static final Handler main=new Handler(Looper.getMainLooper());
    private static volatile Link selected;
    private static int generation;
    private static final class Link {
        final Library library;
        final String device;
        final int token=++generation;
        JSONObject player;
        long at;
        RemotePlayback owner;
        Link(Library library,JSONObject player)throws JSONException{
            this.library=library;
            this.device=player.getString("device");
            this.player=player;
            at=SystemClock.elapsedRealtime();
        }
        boolean active(){return this==selected&&library==Library.active;}
    }
    static boolean connected(){return selected!=null&&selected.active();}
    static void select(Context context,Library library,JSONObject player)throws Exception{
        if(player==null){
            selected=null;
            context.stopService(new Intent(context,RemotePlayback.class));
            return;
        }
        Link next=new Link(library,player);
        if(library!=Library.active||!next.device.matches("[0-9a-f]{32}")||
            !library.tracks.containsKey(player.getString("id"))||player.getLong("sequence")<=0)
            throw new IOException();
        if(selected!=null&&selected.active()&&selected.device.equals(next.device))return;
        context.startForegroundService(new Intent(context,RemotePlayback.class).setAction("connect"));
        if(Playback.instance!=null)Playback.instance.suspendLocal();
        selected=next;
    }
    // Called on the main thread. Send the original snapshot and its age so
    // the UI can advance the thumb without accumulating round-off errors.
    static JSONObject snapshot(){
        return connected()?selected.player:null;
    }
    static long age(){return connected()?SystemClock.elapsedRealtime()-selected.at:0;}

    private final ExecutorService watches=Executors.newSingleThreadExecutor();
    private final ExecutorService buttons=Executors.newSingleThreadExecutor();
    private final ExecutorService pictures=Executors.newSingleThreadExecutor();
    private MediaSession session;
    private Link link;
    private int failures;
    private Bitmap art;
    private JSONObject track;
    private Future<?> artwork;
    private boolean foreground,lastPlaying;
    private long lastDuration;

    // One command may be pending per computer. Serialize the lock screen
    // and app controls together, independently of the long poll.
    static JSONObject send(Library library,String device,String command,JSONObject args)throws Exception{
        Link target=selected;
        if(target==null||target.library!=library||!target.device.equals(device)||
            !Arrays.asList("play","pause","next","prev","seek","repeat","shuffle","queue",
                "queueIds","editQueue","playAt").contains(command))throw new IOException();
        synchronized(target){
            if(!target.active())throw new IOException();
            JSONObject remote=library.api("sawnicConnect","op","send","device",device,
                "command",command,"args",args.toString()).getJSONObject("remote");
            if(!target.active())throw new IOException();
            main.post(()->{
                if(target.active()&&target.owner!=null)target.owner.accept(target,remote.optJSONObject("player"));
            });
            return remote;
        }
    }
    private void control(Link target,String action,long ms){
        if(!target.active()||target!=link)return;
        if("stop".equals(action)){disconnect();return;}
        JSONObject state=target.player;
        buttons.execute(()->{
            try{
                JSONObject args=new JSONObject();
                if("seek".equals(action))args.put("ms",Math.max(0,ms))
                    .put("index",state.getInt("queueIndex")).put("version",state.getInt("queueVersion"));
                if(target.active())send(target.library,target.device,action,args);
            }catch(Exception ignored){} // The watch remains authoritative. Never replay a skip.
        });
    }
    private void watch(Link target){
        if(!target.active()||link!=target)return;
        String sequence=target.player.optString("sequence");
        watches.execute(()->{
            if(!target.active())return;
            try{
                JSONObject remote=target.library.api("sawnicConnect","op","watch",
                    "device",target.device,"sequence",sequence).getJSONObject("remote");
                main.post(()->{
                    if(!target.active()||link!=target)return;
                    failures=0;
                    accept(target,remote.optJSONObject("player"));
                    if(target.active())main.postDelayed(()->watch(target),40);
                });
            }catch(Exception e){
                main.post(()->{
                    if(!target.active()||link!=target)return;
                    if(++failures>=3)disconnect();
                    else main.postDelayed(()->watch(target),1200);
                });
            }
        });
    }
    private void accept(Link target,JSONObject player){
        if(link!=target||!target.active())return;
        if(player==null||!target.device.equals(player.optString("device"))){disconnect();return;}
        if(player.optLong("sequence")<target.player.optLong("sequence"))return;
        target.player=player;
        target.at=SystemClock.elapsedRealtime();
        publish(false);
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        Link current=selected;
        if(intent==null||current==null||!current.active()){
            stopSelf();return START_NOT_STICKY;
        }
        if("connect".equals(intent.getAction())){
            if(current!=link)connect(current);
        }else if(intent.getIntExtra("token",-1)==current.token){
            control(current,intent.getAction(),0);
        }
        return START_NOT_STICKY;
    }
    private PendingIntent open(){
        return PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
    }
    private PendingIntent action(String action){
        Intent i=new Intent(this,RemotePlayback.class).setAction(action).putExtra("token",link.token);
        return PendingIntent.getService(this,link.token,i,PendingIntent.FLAG_IMMUTABLE);
    }
    private void connect(Link target){
        if(session!=null)session.release();
        link=target;
        target.owner=this;
        track=null;
        failures=0;
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(Playback.CHANNEL,"Sawnic",NotificationManager.IMPORTANCE_LOW));
        session=new MediaSession(this,"Sawnic Connect");
        session.setSessionActivity(open());
        session.setPlaybackToRemote(new VolumeProvider(VolumeProvider.VOLUME_CONTROL_FIXED,1,1){});
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){control(target,"play",0);}
            @Override public void onPause(){control(target,"pause",0);}
            @Override public void onSkipToPrevious(){control(target,"prev",0);}
            @Override public void onSkipToNext(){control(target,"next",0);}
            @Override public void onSeekTo(long ms){control(target,"seek",ms);}
            @Override public void onStop(){control(target,"stop",0);}
        });
        session.setActive(true);
        publish(false);
        watch(target);
    }
    private void loadArt(Link target,JSONObject song){
        if(artwork!=null)artwork.cancel(true);
        art=null;
        artwork=pictures.submit(()->{
            try{
                Bitmap bitmap=Playback.cover(target.library,song);
                main.post(()->{
                    if(target.active()&&link==target&&track==song&&bitmap!=null){
                        art=bitmap;
                        publish(true);
                    }
                });
            }catch(Exception ignored){}
        });
    }
    private void publish(boolean metadataChanged){
        JSONObject p=link.player;
        JSONObject song=link.library.tracks.get(p.optString("id"));
        if(song==null){disconnect();return;}
        if(track!=song){
            metadataChanged=true;
            track=song;
            loadArt(link,song);
        }
        long duration=p.optLong("duration");
        boolean playing=p.optBoolean("playing"),ready=p.optBoolean("ready");
        int state=playing?(ready?PlaybackState.STATE_PLAYING:PlaybackState.STATE_BUFFERING):PlaybackState.STATE_PAUSED;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|
                PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_STOP)
            .setState(state,p.optLong("position"),playing&&ready?(float)p.optDouble("speed",1):0,link.at).build());
        // A watch timeout sends a fresh position even when nothing else changed.
        // Avoid re-sending bitmaps or rebuilding the notification on every poll.
        metadataChanged|=duration!=lastDuration;
        if(!metadataChanged&&foreground&&playing==lastPlaying)return;
        lastDuration=duration;
        lastPlaying=playing;
        String title=track.optString("name"),artist=track.optString("artist");
        String device=p.optString("platform")+" · "+link.device.substring(28).toUpperCase(java.util.Locale.ROOT);
        if(metadataChanged)session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE,title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST,artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM,track.optString("album"))
            .putLong(MediaMetadata.METADATA_KEY_DURATION,duration)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,art).build());
        Notification note=new Notification.Builder(this,Playback.CHANNEL)
            .setContentTitle(title).setContentText(artist).setSubText(device).setContentIntent(open())
            .setSmallIcon(android.R.drawable.ic_media_play).setLargeIcon(art)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setOnlyAlertOnce(true).setShowWhen(false)
            .setOngoing(playing).setDeleteIntent(action("stop"))
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous,"Previous",action("prev")).build())
            .addAction(new Notification.Action.Builder(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,
                playing?"Pause":"Play",action(playing?"pause":"play")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next,"Next",action("next")).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2))
            .build();
        if(!foreground){startForeground(NOTE,note);foreground=true;}
        else getSystemService(NotificationManager.class).notify(NOTE,note);
    }
    private void disconnect(){
        if(selected==link)selected=null;
        stopSelf();
    }
    @Override public void onDestroy(){
        if(selected==link)selected=null;
        if(session!=null)session.release();
        watches.shutdownNow();buttons.shutdownNow();pictures.shutdownNow();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
