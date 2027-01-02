package space.sawn.sawnic;

import android.app.*;
import android.content.*;
import android.media.*;
import android.graphics.*;
import java.util.concurrent.*;
import android.media.session.*;
import android.os.*;
import java.util.*;
import org.json.*;

public final class Playback extends Service {
    static final String CHANNEL="listening";
    static Playback instance;
    static final class Request {
        final Library source;
        final List<String> songs,favorites;
        final int index,kind;
        final boolean shuffle;
        final String radio;
        Request(Library source,List<String> songs,int index,int kind,boolean shuffle,List<String> favorites,String radio){
            this.radio=radio;
            this.source=source;this.songs=songs;this.index=index;this.kind=kind;this.shuffle=shuffle;this.favorites=favorites;
        }
    }
    static Request upcoming;
    private static Library parkedAccount;
    private static QueueStore.State parked;
    static void park(Context context,Library source,QueueStore.State state){
        parkedAccount=source;parked=state;
        context.startService(new Intent(context,Playback.class).setAction("restore"));
    }
    private final Set<String> favorites=new HashSet<>();
    private final LinkedHashSet<String> skipped=new LinkedHashSet<>();
    private int savedVersion=-1;
    private long revision,checkpointAt,resumeAt;
    private boolean dormant;
    void checkpoint(){
        if(track==null||library!=Library.active||queue.isEmpty()||index<0||index>=queue.size())return;
        boolean changed=savedVersion!=queueVersion;
        if(changed){revision=System.nanoTime();savedVersion=queueVersion;}
        library.queueStore.save(revision,changed?queue:null,index,mixKind,position(),listening.heard,listening.reported);
        checkpointAt=SystemClock.elapsedRealtime();
    }
    private void restore(QueueStore.State saved){
        library=Library.active;
        queue=saved.queue;index=saved.index;mixKind=saved.kind;
        track=library.tracks.get(queue.get(index));
        if(track==null){stopSelf();return;}
        if(!library.options.optBoolean("autoplay")||queue.repeat!=PlaybackQueue.OFF)queue.stopAutomatic(index);
        dormant=true;
        favorites.addAll(library.favorites());
        if(mixKind==1)discovery=new Discovery(new ArrayList<>(favorites));
        occurrence=queue.occurrence(index);
        resumeAt=saved.position;
        if(duration()>0&&resumeAt>=duration())resumeAt=0;
        listening=new Listening(saved.heard,saved.reported);
        queueVersion++;
        checkpoint();
    }
    void editQueue(Library source,JSONObject args)throws Exception{
        if(source!=library||track==null||queue.isEmpty())throw new IllegalStateException();
        String edit=args.getString("edit");
        if("next".equals(edit)){
            String id=args.getString("id");
            if(!library.tracks.containsKey(id)||(localOnly&&!library.downloads.has(id)))throw new IllegalArgumentException();
            queue.playNext(index,id);
        }else{
            if(args.getInt("version")!=queueVersion||args.getInt("index")!=index)throw new IllegalArgumentException();
            if("tune".equals(edit)){
                if(mixKind!=args.getInt("kind")||(mixKind!=0&&mixKind!=1))throw new IllegalArgumentException();
                JSONArray songs=args.getJSONArray("ids");
                if(songs.length()>40)throw new IllegalArgumentException();
                List<String> order=new ArrayList<>();
                for(int i=0;i<songs.length();i++){
                    String remote=songs.getString(i);
                    if(!source.tracks.containsKey(remote))throw new IllegalArgumentException();
                    if(!localOnly||source.downloads.has(remote))order.add(remote);
                }
                queue.retune(index,order);
            }else if("radio".equals(edit)){
                if(radio.isEmpty()||!radio.equals(args.getString("id")))throw new IllegalArgumentException();
                JSONArray songs=args.getJSONArray("ids");
                int selected=args.getInt("start");
                if(songs.length()>40||!queue.get(index).equals(songs.getString(selected)))throw new IllegalArgumentException();
                List<String> order=new ArrayList<>();
                for(int i=0;i<songs.length();i++){
                    String remote=songs.getString(i);
                    if(!source.tracks.containsKey(remote))throw new IllegalArgumentException();
                    order.add(remote);
                }
                PlaybackQueue next=new PlaybackQueue(order);
                next.repeat=queue.repeat;
                index=queue.shuffled?next.toggle(selected):selected;
                queue=next;
            }else if(!queue.edit(edit,index,args.optInt("from",-1),args.optInt("to",-1)))throw new IllegalArgumentException();
        }
        occurrence=queue.occurrence(index);
        queueVersion++;
        checkpoint();
        prepareDiscovery();
    }
    private PlaybackQueue queue=new PlaybackQueue(Collections.emptyList());
    private int index, occurrence, mixKind=-1;
    private String radio="";
    private boolean localOnly;
    private Library library;
    private AudioManager manager;
    private AudioFocusRequest focus;
    private MediaSession session;
    private MediaPlayer player;
    private JSONObject streamInfo;
    private int queueVersion;
    boolean prefer(AudioDeviceInfo device){
        return player==null||library.output.prefer(player,device);
    }
    private SoundSettings sound=new SoundSettings();
    private SoundSettings fadingSound;
    private MediaPlayer outgoing;
    private float gain=1, outgoingGain=1, outgoingRate=1;
    private long fadeStart,fadeTime;
    private boolean announced;
    private Listening listening=new Listening();
    private long pendingSeek=-1;
    private final ExecutorService reports=Executors.newSingleThreadExecutor();

    void updateSound(){
        if(library==null||library!=Library.active)return;
        if(!queue.isEmpty()&&!library.options.optBoolean("autoplay")&&queue.stopAutomatic(index)){
            queueVersion++;checkpoint();
        }
        prepareDiscovery();
        if(ready){
            gain=sound.apply(player,track,library.options);
            if(library.options.optInt("fade")==0)endFade();
            volume();
        }
        updateSpeed();
    }
    private void endFade(){
        if(outgoing==null)return;
        fadingSound.close();
        outgoing.release();outgoing=null;
        if(ready)player.setVolume(gain*sleepVolume,gain*sleepVolume);
    }
    private void volume(){
        if(!ready)return;
        float fraction=1;
        if(outgoing!=null){
            fraction=Math.min(1f,(float)(SystemClock.elapsedRealtime()-fadeStart)/Math.max(1,fadeTime));
            float old=(1-fraction)*outgoingGain*sleepVolume;
            outgoing.setVolume(old,old);
            if(fraction>=1)endFade();
        }
        player.setVolume(gain*fraction*sleepVolume,gain*fraction*sleepVolume);
    }
    private void nowPlaying(){
        Library lib=library;
        String id=track.optString("remote");
        reports.execute(()->{
            if(lib!=Library.active||!lib.connected())return;
            try{lib.api("scrobble","id",id,"submission","false");}
            catch(Exception ignored){}
        });
    }
    private final ExecutorService recommendations=Executors.newSingleThreadExecutor();
    private Discovery discovery;
    private Future<?> pendingDiscovery;
    void favorite(Library source,String id,boolean liked){
        if(source!=library)return;
        if(liked){favorites.add(id);skipped.remove(id);}else favorites.remove(id);
        if(discovery!=null)discovery.favorite(id,liked);
        prepareDiscovery();
    }
    private boolean canExtend(){
        return library!=null && library==Library.active && !queue.autoStopped && queue.repeat==PlaybackQueue.OFF
            && !localOnly && library.options.optBoolean("autoplay") && library.connected();
    }
    private void prepareDiscovery(){
        if(pendingDiscovery!=null)pendingDiscovery.cancel(true);
        if(!ready||!playing||!canExtend()||queue.size()-index>(discovery!=null?4:3))return;
        Library source=library;
        Discovery wave=discovery;
        List<String> seeds=wave==null?Collections.singletonList(queue.get(queue.size()-1)):wave.sources(queue,index);
        MixTaste taste=new MixTaste(source.options.optJSONObject("mix"+mixKind));
        int version=queueVersion,at=index;
        int window=Math.max(1,Math.min(60,source.tracks.size()/2));
        List<String> tail=new ArrayList<>(queue.subList(Math.max(0,index-window+1),queue.size()));
        Set<String> likes=new HashSet<>(favorites),avoid=new HashSet<>(skipped);
        pendingDiscovery=recommendations.submit(()->{
            List<List<String>> results=new ArrayList<>();
            for(String seed:seeds){
                if(Thread.currentThread().isInterrupted()||source!=Library.active)return;
                try{results.add(source.discover(seed));}catch(Exception ignored){}
            }
            if(Thread.currentThread().isInterrupted())return;
            List<String> fallback=Recommendations.select(source.tracks,tail,likes,source.history(),avoid,
                    results.isEmpty()?Collections.emptyList():results.get(0),taste);
            if(Thread.currentThread().isInterrupted())return;
            handler.post(()->{
                if(instance!=this||!playing||wave!=discovery||version!=queueVersion||index!=at||source!=library||!canExtend())return;
                List<String> next=wave==null?fallback:wave.select(source,queue,index,results,taste);
                if(next.isEmpty())next=fallback;
                if(next.isEmpty())return;
                int before=index;
                index=queue.trimHistory(index);
                if(before!=index)occurrence=queue.occurrence(index);
                if(wave!=null)wave.trimmed+=before-index;
                queue.addAutomatic(next);
                queueVersion++;
                checkpoint();
            });
        });
    }

    private void recordProgress(long position,long duration){
        if(!announced){announced=true;nowPlaying();}
        if(listening.advance(position,duration)){
            ScrobbleService.count(library,track.optString("remote"));
            checkpoint();
        }
    }
    private final Runnable monitor=new Runnable(){
        public void run(){
            if(!playing||!ready||library!=Library.active)return;
            long at=position(),total=duration();
            if(pendingSeek<0)recordProgress(at,total);
            if(SystemClock.elapsedRealtime()-checkpointAt>=4000)checkpoint();
            long left=(long)((total-at)/actualRate);
            long fade=Math.min(library.options.optInt("fade")*1000L,(long)(total/actualRate/3));
            if(outgoing!=null)volume();
            int next=queue.afterCompletion(index);
            // The outgoing song stops reporting progress once the next one starts.
            if(!stopAtEnd && pendingSeek<0 && fade>0 && left>100 && left<=fade && outgoing==null && next>=0 && next!=index
                && total>0 && at>=total-total/4){
                beginFade(left);
                index=next;
                start(false);
                return;
            }
            handler.postDelayed(this,outgoing==null?200:40);
        }
    };
    private void beginFade(long ms){
        outgoing=player;outgoingGain=gain;outgoingRate=actualRate;player=null;ready=false;
        fadingSound=sound;sound=new SoundSettings();
        fadeTime=ms;
    }
    private void manualFade(String nextId){
        if(!playing||!ready||track==null||nextId.equals(track.optString("remote")))return;
        long ms=Math.min(library.options.optInt("fade")*1000L,(long)((duration()-position())/actualRate));
        if(ms<=100)return;
        endFade();
        beginFade(ms);
    }
    private void watch(){
        handler.removeCallbacks(monitor);
        handler.post(monitor);
    }
    private boolean ready,playing,failed,foreground;
    private boolean stopAtEnd;
    private long deadline;
    private float sleepVolume=1;
    private long secondsLeft(){
        if(stopAtEnd && ready)return Math.max(0,Math.round((duration()-position())/actualRate/1000f));
        return Math.max(0,(deadline-SystemClock.elapsedRealtime()+999)/1000);
    }
    void sleep(int minutes){
        handler.removeCallbacks(sleepCheck);
        stopAtEnd=minutes==-1;
        deadline=minutes>0?SystemClock.elapsedRealtime()+minutes*60000L:0;
        sleepVolume=1;
        volume();
        if(stopAtEnd||deadline!=0)handler.post(sleepCheck);
    }
    private final Runnable sleepCheck=new Runnable(){
        public void run(){
            if(!stopAtEnd && deadline==0)return;
            if(!stopAtEnd && SystemClock.elapsedRealtime()>=deadline){
                pause();sleep(0);return;
            }
            float next=stopAtEnd&&!ready?1:Math.min(1,secondsLeft()/15f);
            if(next!=sleepVolume){sleepVolume=next;volume();}
            handler.postDelayed(this,250);
        }
    };
    private float actualRate=1f;
    void updateSpeed(){
        // Setting a nonzero PlaybackParams speed resumes a paused MediaPlayer.
        if(!ready || !playing || track==null || library!=Library.active)return;
        float rate=SoundSettings.speed(library);
        if(rate!=1f || actualRate!=1f){
            try{
                player.setPlaybackParams(new PlaybackParams().allowDefaults().setSpeed(rate).setPitch(SoundSettings.preserve(library)?1f:rate));
                actualRate=rate;
            }catch(IllegalStateException|IllegalArgumentException ignored){
                actualRate=1f;
            }
        }
        publish();
    }
    private JSONObject track;
    private Bitmap art;
    private final ExecutorService pictures=Executors.newSingleThreadExecutor();
    static Bitmap cover(Library current,JSONObject song)throws Exception{
        byte[] bytes=current.cover(song.optString("cover"));
        BitmapFactory.Options opts=new BitmapFactory.Options();
        opts.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
        if(opts.outWidth<=0||opts.outHeight<=0||opts.outWidth>2048||opts.outHeight>2048)return null;
        opts.inJustDecodeBounds=false;
        return BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);
    }
    private void updateArt(JSONObject song){
        art=null;
        Library current=library;
        pictures.execute(()->{
            try{
                Bitmap image=cover(current,song);
                handler.post(()->{if(instance==this&&track==song&&image!=null){art=image;publish();}});
            }catch(Exception ignored){}
        });
    }
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final AudioAttributes attributes=new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
    private final BroadcastReceiver unplug=new BroadcastReceiver(){
        @Override public void onReceive(Context c,Intent intent){pause();if(library!=null)library.output.disconnected(player);}
    };
    private Runnable removeModeListener;
    private boolean waitingForFocus, resumeOnReturn;

    private void focusChanged(int change){
        if(instance!=this||library!=Library.active)return;
        if(change==AudioManager.AUDIOFOCUS_GAIN){
            if(waitingForFocus){
                waitingForFocus=false;
                if(manager.getMode()==AudioManager.MODE_NORMAL && !failed)resume();
                else pause();
            }
        }else if(change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT||
                 change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK){
            if(playing){
                // Keep our request and foreground service alive until Android returns focus.
                waitingForFocus=true;
                pausePlayer();
            }
        }else if(change==AudioManager.AUDIOFOCUS_LOSS){
            boolean interrupted=playing||waitingForFocus;
            pause();
            // A full loss does not deliver GAIN. Only consider resuming when
            // the listener explicitly returns to Sawnic and other media stopped.
            resumeOnReturn=interrupted && manager.getMode()==AudioManager.MODE_NORMAL;
        }
    }
    void returnedToPlayer(){
        if(!resumeOnReturn)return;
        resumeOnReturn=false;
        if(library==Library.active && !failed && manager.getMode()==AudioManager.MODE_NORMAL
                && !manager.isMusicActive())resume();
    }

    @Override public void onCreate(){
        super.onCreate();
        instance=this;
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel(CHANNEL,"Sawnic",NotificationManager.IMPORTANCE_LOW));
        manager=getSystemService(AudioManager.class);
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(this::focusChanged,handler).build();
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(unplug,filter,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(unplug,filter);
        if(Build.VERSION.SDK_INT>=31)watchMode();
        session=new MediaSession(this,"Sawnic");
        session.setSessionActivity(open());
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){resume();}
            @Override public void onPause(){pause();}
            @Override public void onSkipToPrevious(){skip(-1);}
            @Override public void onSkipToNext(){skip(1);}
            @Override public void onSeekTo(long ms){seek(ms);}
            @Override public void onStop(){stopSelf();}
        });
        // A restored queue stays silent and does not claim media controls.
    }
    private void watchMode(){
        AudioManager.OnModeChangedListener listener=mode->{if(mode==AudioManager.MODE_RINGTONE||
            mode==AudioManager.MODE_IN_CALL||mode==AudioManager.MODE_IN_COMMUNICATION)pause();};
        manager.addOnModeChangedListener(getMainExecutor(),listener);
        removeModeListener=()->manager.removeOnModeChangedListener(listener);
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int startId){
        if(intent==null||Library.active==null){stopSelf();return START_NOT_STICKY;}
        String action=intent.getAction();
        if("restore".equals(action)){
            QueueStore.State saved=parked;
            boolean matches=parkedAccount==Library.active;
            parked=null;parkedAccount=null;
            if(track==null&&upcoming==null){
                if(saved==null||!matches)stopSelf();else restore(saved);
            }
        }else if("queue".equals(action)&&upcoming!=null){
            Request request=upcoming;upcoming=null;
            if(request.source!=Library.active){stopSelf();return START_NOT_STICKY;}
            library=request.source;
            queue=new PlaybackQueue(request.songs);queueVersion++;
            if(request.shuffle)queue.shuffleAll();
            index=request.index;
            manualFade(queue.get(index));
            mixKind=request.kind;radio=request.radio;
            favorites.clear();favorites.addAll(request.favorites);
            discovery=mixKind==1?new Discovery(request.favorites):null;
            localOnly=false;resumeAt=0;
            start(false);
        }else if("pause".equals(action))pause();
        else if("play".equals(action))resume();
        else if("prev".equals(action))skip(-1);
        else if("next".equals(action))skip(1);
        else if("stop".equals(action))stopSelf();
        return START_NOT_STICKY;
    }
    private PendingIntent open(){
        return PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification.Action button(int icon,String action){
        Intent i=new Intent(this,Playback.class).setAction(action);
        return new Notification.Action.Builder(icon,action,
            PendingIntent.getService(this,0,i,PendingIntent.FLAG_IMMUTABLE)).build();
    }
    private long position(){
        // MediaPlayer seeks asynchronously. A second Previous must see the new position immediately.
        if(pendingSeek>=0)return pendingSeek;
        return ready?Math.max(0,player.getCurrentPosition()):resumeAt;
    }
    private long duration(){return ready&&player.getDuration()>0?player.getDuration():track.optLong("seconds")*1000;}
    private void publish(){
        if(track==null||dormant)return;
        String title=track.optString("name"),artist=track.optString("artist");
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE,title).putString(MediaMetadata.METADATA_KEY_ARTIST,artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM,track.optString("album"))
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,art)
            .putLong(MediaMetadata.METADATA_KEY_DURATION,duration()).build());
        int state=playing?(ready?PlaybackState.STATE_PLAYING:PlaybackState.STATE_BUFFERING):PlaybackState.STATE_PAUSED;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|
                PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SEEK_TO|PlaybackState.ACTION_STOP)
            .setState(state,position(),playing&&ready?actualRate:0).build());
        Notification note=new Notification.Builder(this,CHANNEL)
            .setContentTitle(title).setContentText(artist).setContentIntent(open())
            .setLargeIcon(art).setSmallIcon(android.R.drawable.ic_media_play).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true).setShowWhen(false).setOngoing(playing)
            .setDeleteIntent(PendingIntent.getService(this,0,new Intent(this,Playback.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE))
            .addAction(button(android.R.drawable.ic_media_previous,"prev"))
            .addAction(playing?button(android.R.drawable.ic_media_pause,"pause"):button(android.R.drawable.ic_media_play,"play"))
            .addAction(button(android.R.drawable.ic_media_next,"next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0,1,2))
            .build();
        if(playing||waitingForFocus){
            if(!foreground){startForeground(41,note);foreground=true;}
            else getSystemService(NotificationManager.class).notify(41,note);
        }else{
            if(foreground)stopForeground(STOP_FOREGROUND_DETACH);
            foreground=false;
            getSystemService(NotificationManager.class).notify(41,note);
        }
    }
    // MediaPlayer may retry an HTTP 503 for minutes without calling onError.
    // Probe only a stalled remote stream, never add a round trip to normal play.
    private final Runnable checkStream=()->{
        MediaPlayer pending=player;
        Library source=library;
        if(pending==null||ready||!playing||source.downloads.has(queue.get(index)))return;
        reports.execute(()->{
            try{source.api("ping");}
            catch(Exception unavailable){
                handler.post(()->{
                    if(player==pending&&!ready&&playing&&library==Library.active)error(true);
                });
            }
        });
    };
    private void clearPlayer(){
        handler.removeCallbacks(checkStream);
        handler.removeCallbacks(monitor);
        sound.close();
        ready=false;actualRate=1f;pendingSeek=-1;
        streamInfo=null;
        if(player!=null){player.release();player=null;}
    }
    private boolean requestFocus(){
        if(manager.getMode()==AudioManager.MODE_IN_CALL||manager.getMode()==AudioManager.MODE_RINGTONE||
            manager.getMode()==AudioManager.MODE_IN_COMMUNICATION||
            manager.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED){pause();return false;}
        return true;
    }
    // Keep repeated entries in order and remap the requested position once.
    // Called on network loss or after the server rejects both stream formats.
    private boolean useDownloads(int direction){
        int mapped=queue.retain(index,library.downloads::has,false,direction);
        if(mapped<0)return false;
        index=mapped;
        queueVersion++;
        localOnly=true;
        return true;
    }
    private void start(boolean fallback){start(fallback,1);}
    private void start(boolean fallback,int direction){
        if(RemotePlayback.connected())return;
        waitingForFocus=resumeOnReturn=false;
        dormant=false;
        if(!session.isActive())session.setActive(true);
        if(player!=null)endFade();
        if(library!=Library.active||index<0||index>=queue.size()){stopSelf();return;}
        clearPlayer();
        if(!fallback && !library.connected() && (!localOnly || !library.downloads.has(queue.get(index)))){
            if(!useDownloads(direction)){
                track=library.tracks.get(queue.get(index));
                if(track==null){stopSelf();return;}
                playing=true;publish();
                failed=true;pause();return;
            }
        }
        String id=queue.get(index);
        boolean continuing=track!=null&&id.equals(track.optString("remote"))&&(resumeAt>0||fallback);
        if(!continuing)resumeAt=0;
        occurrence=queue.occurrence(index);
        if(track!=null&&!library.tracks.containsKey(track.optString("remote")))reconcile(library);
        track=library.tracks.get(id);
        if(track==null){stopSelf();return;}
        playing=true;failed=false;
        announced=false;
        if(!continuing)listening=new Listening();
        listening.seek(resumeAt);
        checkpoint();
        updateArt(track);
        publish();
        if(!requestFocus())return;
        try{
            player=new MediaPlayer();
            player.setAudioAttributes(attributes);
            library.output.apply(player);
            player.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
            player.setOnPreparedListener(p->{
                if(p!=player)return;
                handler.removeCallbacks(checkStream);
                ready=true;
                prepareDiscovery();
                readAudioInfo(p);
                gain=sound.apply(p,track,library.options);
                if(outgoing!=null){
                    fadeTime=Math.min(fadeTime,(long)((outgoing.getDuration()-outgoing.getCurrentPosition())/outgoingRate));
                    fadeTime=Math.min(fadeTime,(long)(duration()/SoundSettings.speed(library)/3));
                    fadeStart=SystemClock.elapsedRealtime();
                    if(fadeTime<=100)endFade();
                }
                if(resumeAt>0){
                    pendingSeek=Math.min(resumeAt,Math.max(0,duration()-1));
                    resumeAt=0;
                    p.seekTo(pendingSeek,MediaPlayer.SEEK_CLOSEST);
                }
                volume();
                if(playing){p.start();updateSpeed();library.played(track);watch();}
                else publish();
            });
            player.setOnSeekCompleteListener(p->{
                if(p!=player)return;
                pendingSeek=-1;
                listening.seek(position());
                publish();
            });
            player.setOnCompletionListener(p->{
                if(p!=player||!playing)return;
                if(pendingSeek<0){
                    long total=duration();
                    recordProgress(total,total);
                }
                if(stopAtEnd || (deadline>0 && SystemClock.elapsedRealtime()>=deadline)){
                    pause();seek(0);sleep(0);return;
                }
                int next=queue.afterCompletion(index);
                if(next<0){pause();seek(0);}
                else if(next==index && library.tracks.containsKey(queue.get(index))){
                    // Reuse the prepared source, including downloaded and transcoded tracks.
                    announced=false;listening=new Listening();
                    seek(0);p.start();library.played(track);watch();publish();
                }else skip(1,false);
            });
            player.setOnErrorListener((p,what,extra)->{
                if(p==player)error(fallback);
                return true;
            });
            streamInfo=new JSONObject();
            player.setDataSource(library.stream(id,fallback,streamInfo));
            player.prepareAsync();
            if(!library.downloads.has(id))handler.postDelayed(checkStream,1800);
        }catch(Exception e){error(fallback);}
    }
    private void error(boolean fallback){
        endFade();
        clearPlayer();
        if(!fallback&&playing&&library.connected()){start(true);return;}
        if(playing&&!library.downloads.has(queue.get(index))&&useDownloads(1)){
            start(false);return;
        }
        failed=true;pause();
    }
    // A rescan may remove a song while MediaPlayer still has the stream open.
    // Keep that slot until playback moves on, preserving duplicates and order.
    void reconcile(Library source){
        if(source!=library||queue.isEmpty())return;
        Map<String,JSONObject> entries=library.tracks;
        int size=queue.size();
        index=queue.retain(index,entries::containsKey,true,1);
        if(size!=queue.size()){
            occurrence=queue.occurrence(index);
            queueVersion++;checkpoint();
            prepareDiscovery();
        }
    }
    void toggleShuffle(){
        if(queue.isEmpty())return;
        index=queue.toggle(index);
        queueVersion++;
        checkpoint();
        prepareDiscovery();
    }
    void cycleRepeat(){
        queue.repeat=(queue.repeat+1)%3;
        if(!queue.isEmpty()&&queue.repeat!=PlaybackQueue.OFF)queue.stopAutomatic(index);
        queueVersion++;checkpoint();
        prepareDiscovery();
    }
    JSONArray skippedIds(){return new JSONArray(skipped);}
    JSONArray queueIds(){return new JSONArray(queue);}
    void playAt(int version,int at){
        if(version!=queueVersion||at<0||at>=queue.size())return;
        manualFade(queue.get(at));
        index=at;resumeAt=0;
        start(false);
    }
    void skip(int delta){skip(delta,true);}
    private void skip(int delta,boolean manual){
        if(queue.isEmpty())return;
        if(manual&&delta>0&&playing&&position()<20000){
            String id=queue.get(index);
            if(discovery!=null)discovery.skip(id);
            skipped.add(id);
            if(skipped.size()>30)skipped.remove(skipped.iterator().next());
        }
        if(delta<0&&PlaybackQueue.restart(library.options.optString("previousMode"),playing,position())){
            seek(0);
            return;
        }
        if(queue.size()==1&&!library.tracks.containsKey(queue.get(0))){seek(0);return;}
        if(manual)manualFade(queue.get((index+delta+queue.size())%queue.size()));
        resumeAt=0;
        index=(index+delta+queue.size())%queue.size();
        start(false,delta);
    }
    private void pausePlayer(){
        handler.removeCallbacks(checkStream);
        handler.removeCallbacks(monitor);
        endFade();
        if(ready&&player.isPlaying())player.pause();
        playing=false;
        checkpoint();
        publish();
    }
    void pause(){
        waitingForFocus=resumeOnReturn=false;
        pausePlayer();
        manager.abandonAudioFocusRequest(focus);
    }
    // Keep the local queue and resume point, but retire its media controls
    // while Android is showing a desktop session.
    void suspendLocal(){
        if(track==null || library!=Library.active)return;
        pause();
        resumeAt=position();
        clearPlayer();
        dormant=true;
        session.setActive(false);
        getSystemService(NotificationManager.class).cancel(41);
    }
    void resume(){
        if(RemotePlayback.connected()||track==null||playing||library!=Library.active)return;
        waitingForFocus=resumeOnReturn=false;
        if(player==null){start(false);return;}
        playing=true;publish();
        if(!requestFocus())return;
        if(ready){player.start();updateSpeed();library.played(track);watch();prepareDiscovery();}
        else {handler.removeCallbacks(checkStream);handler.postDelayed(checkStream,1800);}
    }
    void seek(long ms){
        endFade();
        long target=Math.max(0,ms);
        listening.seek(target);
        if(ready){
            pendingSeek=target;
            player.seekTo(target,MediaPlayer.SEEK_CLOSEST);
        }else resumeAt=target;
        checkpoint();
    }
    // Some devices provide only the MIME type. Keep request limits separate
    // from measured bitrates and never reopen the URL to inspect a track.
    private void readAudioInfo(MediaPlayer p){
        try{
            for(MediaPlayer.TrackInfo item:p.getTrackInfo()){
                if(item.getTrackType()!=MediaPlayer.TrackInfo.MEDIA_TRACK_TYPE_AUDIO)continue;
                MediaFormat format=item.getFormat();
                if(format==null)continue;
                streamInfo.put("mime",format.getString(MediaFormat.KEY_MIME));
                if(format.containsKey(MediaFormat.KEY_BIT_RATE))
                    streamInfo.put("bitRate",Math.round(format.getInteger(MediaFormat.KEY_BIT_RATE)/1000f));
                break;
            }
        }catch(RuntimeException|JSONException ignored){}
    }
    JSONObject state()throws Exception{
        if(track==null)return new JSONObject();
        JSONObject state=new JSONObject().put("id",track.getString("remote")).put("playing",playing).put("error",failed)
            .put("speed",playing&&ready?actualRate:SoundSettings.speed(library))
            .put("preserve",SoundSettings.preserve(library))
            .put("position",position()).put("duration",duration()).put("ready",ready);
        if(ready)state.put("audio",streamInfo);
        if(!library.tracks.containsKey(track.optString("remote")))state.put("retained",track);
        state.put("endTimer",stopAtEnd).put("timer",secondsLeft());
        state.put("shuffle",queue.shuffled).put("repeat",queue.repeat);
        state.put("radio",radio).put("mixKind",mixKind).put("occurrence",occurrence);
        state.put("eqFailed",sound.unavailable).put("queueIndex",index).put("queueVersion",queueVersion);
        library.output.describe(state,ready&&playing?player:null);
        return state;
    }
    @Override public void onDestroy(){
        checkpoint();
        instance=null;upcoming=null;
        manager.abandonAudioFocusRequest(focus);
        if(removeModeListener!=null)removeModeListener.run();
        unregisterReceiver(unplug);
        recommendations.shutdownNow();
        pictures.shutdownNow();reports.shutdownNow();endFade();
        handler.removeCallbacksAndMessages(null);
        clearPlayer();
        session.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(41);
        super.onDestroy();
    }
}
