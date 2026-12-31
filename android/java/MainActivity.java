package space.sawn.sawnic;

import android.app.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.media.AudioManager;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.*;
import android.util.LruCache;
import android.view.*;
import android.webkit.*;
import java.util.*;
import java.util.concurrent.*;
import java.io.*;
import org.json.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN="https://sawnic.invalid/";
    private WebView web;
    private final ConnectivityManager.NetworkCallback networks=new ConnectivityManager.NetworkCallback(){
        private void refresh(){
            runOnUiThread(()->{
                if(web!=null&&!isFinishing())web.evaluateJavascript("window.refreshDownloads?.()",null);
            });
        }
        @Override public void onCapabilitiesChanged(Network n,NetworkCapabilities caps){refresh();}
        @Override public void onLost(Network n){refresh();}
    };
    private Future<Object> initialLibrary;
    private static final ExecutorService updateRequests=Executors.newSingleThreadExecutor();
    private AppUpdate.Release offered;
    private static final int INSTALL_ACCESS=531;
    private int waitingInstall=-1;
    private static final ExecutorService syncRequests=Executors.newSingleThreadExecutor();
    private static final ExecutorService requests=Executors.newSingleThreadExecutor();
    private static final ExecutorService mixes=Executors.newFixedThreadPool(3);
    private static final ExecutorService lyricRequests=Executors.newSingleThreadExecutor();
    private static final ExecutorService transfers=Executors.newSingleThreadExecutor();
    private final LruCache<String,byte[]> cache=new LruCache<String,byte[]>(16*1024*1024){
        @Override protected int sizeOf(String key,byte[] buffer){return buffer.length;}
    };
    private final Handler handler=new Handler(Looper.getMainLooper());
    private final Runnable tick=new Runnable(){
        public void run(){
            try{
                Playback service=Playback.instance;
                String state=(service==null?"{}":service.state().toString());
                web.evaluateJavascript("window.updatePlayer && window.updatePlayer("+state+")",null);
            }catch(Exception ignored){}
            handler.postDelayed(this,450);
        }
    };
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        // Open the account and read disk while Android initializes the WebView.
        initialLibrary=requests.submit(()->handle("restore",new JSONObject(),Library.active));
        web=new WebView(this);
        web.setBackgroundColor(Color.rgb(16,16,18));
        android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
        frame.addView(web);
        setContentView(frame);
        if(Build.VERSION.SDK_INT>=28)getWindow().setNavigationBarDividerColor(Color.TRANSPARENT);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setNavigationBarContrastEnforced(false);
            getWindow().setStatusBarContrastEnforced(false);
            frame.setOnApplyWindowInsetsListener((v,insets)->{
                android.graphics.Insets edges=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(edges.left,edges.top,edges.right,edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        WebSettings settings=web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                return resource(r.getUrl());
            }
        });
        web.addJavascriptInterface(new Bridge(),"Device");
        getSystemService(ConnectivityManager.class).registerDefaultNetworkCallback(networks);
        web.loadUrl(ORIGIN+"index.html");
    }
    private WebResourceResponse resource(Uri url){
        try{
            if(!url.toString().startsWith(ORIGIN))throw new IOException();
            String file=url.getLastPathSegment();
            if("cover".equals(file)){
                Library lib=Library.active;
                String id=url.getQueryParameter("id");
                if(lib==null||id==null)throw new IOException();
                String requested=url.getQueryParameter("size");
                int size="1024".equals(requested)?1024:"320".equals(requested)?320:440;
                String key=lib.folder.getName()+":"+size+":"+id;
                byte[] bytes=cache.get(key);
                if(bytes==null){bytes=lib.cover(id,size,null);cache.put(key,bytes);}
                return new WebResourceResponse("image/jpeg",null,new ByteArrayInputStream(bytes));
            }
            if(!file.matches("index[.]html|mobile[.](js|css)|disc[.]svg|[a-z-]+[.]woff2"))throw new IOException();
            String mime=file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":
                file.endsWith(".svg")?"image/svg+xml":file.endsWith(".woff2")?"font/woff2":"text/html";
            return new WebResourceResponse(mime,"UTF-8",getAssets().open(file));
        }catch(Exception e){
            return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
        }
    }
    private final Runnable resumeAudio=()->{
        Playback p=Playback.instance;
        if(p!=null&&hasWindowFocus())p.returnedToPlayer();
    };
    @Override protected void onResume(){
        super.onResume();web.onResume();handler.post(tick);
        handler.postDelayed(resumeAudio,500);
    }
    @Override protected void onPause(){
        handler.removeCallbacks(resumeAudio);handler.removeCallbacks(tick);
        web.onPause();super.onPause();
    }
    @Override protected void onDestroy(){
        getSystemService(ConnectivityManager.class).unregisterNetworkCallback(networks);
        web.destroy();web=null;super.onDestroy();
    }
    private void installUpdate(int seq,boolean request){
        if(isDestroyed()||isFinishing())return;
        try{
            if(getPackageManager().canRequestPackageInstalls()){
                AppUpdate.install(this);
                reply(seq,"",null);
            }else if(request){
                waitingInstall=seq;
                startActivityForResult(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:"+getPackageName())),INSTALL_ACCESS);
            }else reply(seq,"installPermission",null);
        }catch(Exception e){waitingInstall=-1;reply(seq,"installError",null);}
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode==INSTALL_ACCESS && waitingInstall!=-1){
            int seq=waitingInstall;
            waitingInstall=-1;
            installUpdate(seq,false);
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("window.goBack && window.goBack()",v->{if(!"true".equals(v))moveTaskToBack(true);});
    }
    private void reply(int seq,String error,Object result){
        String js="window.receive("+seq+","+JSONObject.quote(error)+","+(result==null?"null":result.toString())+")";
        runOnUiThread(()->{if(web!=null&&!isFinishing())web.evaluateJavascript(js,null);});
    }
    private void applySystemBars(int color,boolean light){
        if(web==null||isFinishing()||isDestroyed())return;
        Window window=getWindow();
        // The window shows through the system bar and display cutout padding around the WebView.
        window.setBackgroundDrawable(new ColorDrawable(color));
        web.setBackgroundColor(color);
        if(Build.VERSION.SDK_INT>=30){
            WindowInsetsController controller=window.getInsetsController();
            int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if(controller!=null)controller.setSystemBarsAppearance(light?mask:0,mask);
        }else{
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
            View decor=window.getDecorView();
            int flags=decor.getSystemUiVisibility();
            int mask=View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility(light?flags|mask:flags&~mask);
        }
    }
    private final class Bridge {
        @JavascriptInterface public void setSystemBars(String background,boolean light){
            if(background==null||!background.matches("#[0-9a-fA-F]{6}"))return;
            int color=Color.parseColor(background);
            runOnUiThread(()->applySystemBars(color,light));
        }
        @JavascriptInterface public void send(int seq,String action,String body){
            Library lib=Library.active;
            if("clearCache".equals(action)){
                runOnUiThread(()->{
                    if(lib==null||lib!=Library.active||isFinishing()||isDestroyed())return;
                    boolean ru=false;
                    try{ru="ru".equals(new JSONObject(body).getString("lang"));}catch(Exception ignored){}
                    new AlertDialog.Builder(MainActivity.this)
                        .setTitle(ru?"Очистить кэш и перезапустить?":"Clear cache and restart?")
                        .setMessage(ru?"Каталог и обложки загрузятся заново. Вход, настройки и скачанные треки сохранятся.":
                            "The library and artwork will reload. Your sign-in, settings and downloaded tracks will stay on this device.")
                        .setNegativeButton(ru?"Отмена":"Cancel",(dialog,which)->reply(seq,"",null))
                        .setOnCancelListener(dialog->reply(seq,"",null))
                        .setPositiveButton(ru?"Очистить":"Clear cache",(dialog,which)->requests.execute(()->{
                            try{
                                if(lib!=Library.active)throw new IOException();
                                lib.clearCache();
                                runOnUiThread(()->{
                                    if(web==null||lib!=Library.active)return;
                                    cache.evictAll();
                                    web.clearCache(true);
                                    recreate();
                                });
                            }catch(Exception e){reply(seq,"storage",null);}
                        })).show();
                });
                return;
            }
            if("checkUpdates".equals(action)||"installUpdate".equals(action)){
                updateRequests.execute(()->{
                    try{
                        if("checkUpdates".equals(action)){
                            offered=AppUpdate.latest();
                            JSONArray list=new JSONArray();
                            if(offered!=null)list.put(new JSONObject().put("tag_name",offered.tag));
                            reply(seq,"",list);
                        }else{
                            if(offered==null||!offered.tag.equals(new JSONObject(body).getString("tag")))throw new IOException();
                            offered.download(MainActivity.this);
                            runOnUiThread(()->installUpdate(seq,true));
                        }
                    }catch(Exception e){reply(seq,"installError",null);}
                });
                return;
            }
            if("output".equals(action)||"queueIds".equals(action)||"playAt".equals(action)){
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(lib==null||lib!=Library.active||isFinishing()||isDestroyed()){
                        reply(seq,action,null);
                        return;
                    }
                    try{
                        JSONObject args=new JSONObject(body);
                        if("output".equals(action))lib.output.choose(MainActivity.this,lib,args);
                        else if(p==null)throw new IOException();
                        else if("queueIds".equals(action)){reply(seq,"",p.queueIds());return;}
                        else p.playAt(args.getInt("version"),args.getInt("index"));
                        reply(seq,"",null);
                    }catch(Exception e){reply(seq,action,null);}
                });
                return;
            }
            ("discover".equals(action)?mixes:("sync".equals(action)||"artistImages".equals(action)||"charts".equals(action))?syncRequests:"download".equals(action)?transfers:"lyrics".equals(action)?lyricRequests:requests).execute(()->{
                try{
                    JSONObject value=new JSONObject(body);
                    Object result;
                    if("restore".equals(action)&&initialLibrary!=null){
                        Future<Object> boot=initialLibrary;
                        initialLibrary=null;
                        try{result=boot.get();}
                        catch(ExecutionException e){throw new IOException(e.getCause().getMessage());}
                    }else result=handle(action,value,lib);
                    reply(seq,"",result);
                }catch(Exception e){
                    String error=String.valueOf(e.getMessage());
                    reply(seq,Arrays.asList("login","empty","address","api","downloadNetwork").contains(error)?error:"offline",null);
                }
            });
        }
    }
    private Object handle(String action,JSONObject args,Library lib)throws Exception{
        if("restore".equals(action)||"login".equals(action)){
            boolean fresh="login".equals(action);
            Library next=fresh?new Library(this,args):Library.current(this);
            if(next==null)return null;
            if(fresh)next.api("ping");
            JSONObject data=next.library(!fresh);
            synchronized(Library.class){
                if(fresh){
                    Library.remember(this,args.optBoolean("remember")?args:null);
                    Library.active=next;
                }
                next.downloads.schedule(false,false);
            }
            return data;
        }
        if("logout".equals(action)){
            synchronized(Library.class){
                Library.remember(this,null);
                Library.active=null;
                if(lib!=null)lib.downloads.clear();
            }
            if(lib!=null)lib.cache.forget();
            stopService(new Intent(this,Playback.class));
            cache.evictAll();
            return null;
        }
        if(lib==null||lib!=Library.active)throw new IOException();
        String id=args.optString("id");
        switch(action){
            case "sync":
                JSONObject update;
                try{update=lib.refresh(args.optBoolean("force"));}
                catch(Exception e){lib.offline=true;throw e;}
                if(lib!=Library.active)throw new IOException();
                if(update!=null)runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p!=null && lib==Library.active)p.reconcile(lib);
                });
                return update;
            case "timer":
                int minutes=args.getInt("minutes");
                if(minutes< -1 || minutes>1440 || Playback.instance==null)throw new IOException();
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p!=null && lib==Library.active)p.sleep(minutes);
                });
                break;
            case "recentView":
                lib.prefs.edit().putBoolean("showRecentAlbums",args.getBoolean("albums")).apply();
                break;
            case "options":
                boolean mobile=lib.options.optBoolean("mobileDownloads");
                SoundSettings.save(lib,args);
                if(mobile!=lib.options.optBoolean("mobileDownloads"))lib.downloads.schedule(false,true);
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p!=null && lib==Library.active)p.updateSound();
                });
                break;
            case "speed":
                SharedPreferences.Editor edit=lib.prefs.edit();
                {
                    float rate=(float)args.getDouble("speed");
                    if(!lib.tracks.containsKey(id)||!(rate>=0.5f&&rate<=2f))throw new IOException();
                    String speedKey=SoundSettings.rateKey(lib.options,"speed",id);
                    String pitchKey=SoundSettings.rateKey(lib.options,"preserve",id);
                    if(rate==1f)edit.remove(speedKey);else edit.putFloat(speedKey,rate);
                    if(args.getBoolean("preserve"))edit.putBoolean(pitchKey,true);else edit.remove(pitchKey);
                }
                edit.apply();
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p!=null && lib==Library.active)p.updateSpeed();
                });
                break;
            case "quality":
                int rate=args.getInt("rate");
                if(!Arrays.asList(0,96,128,192,256,320).contains(rate))throw new IOException();
                lib.prefs.edit().putInt(args.getBoolean("wifi")?"wifi":"cell",rate).apply();
                break;
            case "charts":return lib.charts(args.getJSONArray("ids"));
            case "artistImages":return lib.artistImages();
            case "discover":return new JSONArray(lib.discover(id));
            case "history":return lib.history();
            case "lyrics":return lib.lyrics(id);
            case "starAlbum":lib.api(args.getBoolean("save")?"star":"unstar","albumId",id);break;
            case "downloadBytes":return lib.downloads.bytes();
            case "downloadNetwork":return lib.downloadNetwork()!=null;
            case "download":return lib.downloads.command(args);
            case "star":
                boolean liked=args.getBoolean("save");
                lib.api(liked?"star":"unstar","id",id);
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p!=null&&lib==Library.active)p.favorite(lib,id,liked);
                });
                break;
            case "playlistChange":return lib.playlistChange(args);
            case "playlist":
                JSONArray list=lib.api("getPlaylist","id",id).getJSONObject("playlist").optJSONArray("entry");
                JSONArray ids=new JSONArray();
                if(list!=null)for(int i=0;i<list.length();i++)ids.put(list.getJSONObject(i).getString("id"));
                return ids;
            case "queue":
                JSONArray items=args.getJSONArray("ids");
                List<String> order=new ArrayList<>();
                int requested=args.getInt("index"),mapped=-1;
                for(int i=0;i<items.length();i++){
                    String remote=items.getString(i);
                    if(!lib.tracks.containsKey(remote))continue;
                    if(i==requested)mapped=order.size();
                    order.add(remote);
                }
                if(mapped<0)throw new IOException();
                final int index=mapped, mixKind=args.optInt("mixKind",-1);
                boolean shuffle=args.optBoolean("shuffle",false);
                ArrayList<String> favorites=new ArrayList<>();
                JSONArray likedIds=args.optJSONArray("favorites");
                if(mixKind==1 && likedIds!=null)
                    for(int i=0;i<Math.min(200,likedIds.length());i++){
                        String song=likedIds.optString(i);
                        if(lib.tracks.containsKey(song))favorites.add(song);
                    }
                runOnUiThread(()->{
                    if(lib!=Library.active)return;
                    Playback.upcoming=order;
                    startForegroundService(new Intent(this,Playback.class).setAction("queue").putExtra("index",index).putExtra("shuffle",shuffle).putExtra("mixKind",mixKind).putStringArrayListExtra("favorites",favorites));
                });
                break;
            case "play":case "pause":case "prev":case "next":case "seek":case "shuffle":case "repeat":
                runOnUiThread(()->{
                    Playback p=Playback.instance;
                    if(p==null||lib!=Library.active)return;
                    switch(action){
                        case "play":p.resume();break;
                        case "pause":p.pause();break;
                        case "prev":p.skip(-1);break;
                        case "next":p.skip(1);break;
                        case "seek":p.seek(args.optLong("ms"));break;
                        case "shuffle":p.toggleShuffle();break;
                        case "repeat":p.cycleRepeat();break;
                    }
                });
                break;
            default:throw new IOException();
        }
        return null;
    }
}
