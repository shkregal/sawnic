package space.sawn.sawnic;

import android.content.SharedPreferences;
import android.media.MediaPlayer;
import android.media.audiofx.Equalizer;
import org.json.*;

final class SoundSettings {
    private static final int[] FREQ={60,150,400,1000,2500,10000};
    private Equalizer eq;
    boolean unavailable;
    static JSONObject load(Library library)throws JSONException{
        JSONObject options=new JSONObject(library.prefs.getString("options","{}"));
        for(String key:new String[]{"showSpeed","sameSpeed","showQuality","normalize","equalizer","compact","mobileDownloads","autoplay","reportStats"})
            options.put(key,options.optBoolean(key,key.equals("autoplay")||key.equals("reportStats")));
        options.put("fade",options.optInt("fade",0)).put("level",options.optString("level","normal"))
            .put("start",options.optString("start","home")).put("theme",options.optString("theme","dark"))
            .put("accent",options.optString("accent","orange"));
        if(!options.has("bands"))options.put("bands",new JSONArray(new int[6]));
        return options;
    }
    static void save(Library lib,JSONObject args)throws JSONException{
        JSONArray bands=args.getJSONArray("bands");
        if(bands.length()!=6||args.getInt("fade")<0||args.getInt("fade")>12)throw new JSONException("range");
        for(int i=0;i<6;i++)if(Math.abs(bands.getDouble(i))>12)throw new JSONException("band");
        SharedPreferences.Editor edit=lib.prefs.edit();
        String source=args.optString("copySpeedFrom");
        args.remove("copySpeedFrom");
        if(args.optBoolean("sameSpeed") && !lib.options.optBoolean("sameSpeed") && lib.tracks.containsKey(source)){
            // Copy the active track only when switching modes. Keep the individual values.
            edit.putFloat(rateKey(args,"speed",source),lib.prefs.getFloat(rateKey(lib.options,"speed",source),1f));
            edit.putBoolean(rateKey(args,"preserve",source),lib.prefs.getBoolean(rateKey(lib.options,"preserve",source),false));
        }
        edit.putString("options",args.toString()).apply();
        lib.options=args;
    }
    static String rateKey(JSONObject options,String property,String id){
        return options.optBoolean("sameSpeed")?"shared:"+property:property+":"+id;
    }
    // Interpolate the six desktop controls onto the device's actual EQ bands.
    private double level(JSONArray values,double hz){
        for(int i=1;i<FREQ.length;i++)if(hz<FREQ[i]){
            double weight=Math.max(0,Math.log(hz/FREQ[i-1])/Math.log((double)FREQ[i]/FREQ[i-1]));
            return values.optInt(i-1)*(1-weight)+values.optInt(i)*weight;
        }
        return values.optInt(FREQ.length-1);
    }
    float apply(MediaPlayer player,JSONObject track,JSONObject options){
        double gain=1;
        JSONObject tags=track.optJSONObject("replayGain");
        if(options.optBoolean("normalize") && tags!=null && Double.isFinite(tags.optDouble("trackGain"))){
            String key=options.optString("level");
            int offset=key.equals("quiet")?-1:key.equals("loud")?7:4;
            double peak=tags.optDouble("trackPeak",0);
            gain=Math.min(peak>0?1/peak:1,Math.pow(10,(tags.optDouble("trackGain")+offset)/20));
        }
        unavailable=false;
        if(!options.optBoolean("equalizer"))close();
        else try{
            if(eq==null)eq=new Equalizer(0,player.getAudioSessionId());
            JSONArray bands=options.optJSONArray("bands");
            short[] range=eq.getBandLevelRange();
            short count=eq.getNumberOfBands();
            for(short i=0;i<count;i++){
                double db=level(bands,eq.getCenterFreq(i)/1000.0);
                eq.setBandLevel(i,(short)Math.max(range[0],Math.min(range[1],Math.round(db*100))));
            }
            if(count==0||eq.setEnabled(true)!=0)throw new IllegalStateException();
            int boost=0;
            for(int i=0;i<6;i++)boost=Math.max(boost,bands.optInt(i));
            gain*=Math.pow(10,-boost/20.0);
        }catch(RuntimeException e){close();unavailable=true;}
        return (float)Math.min(1,gain);
    }
    void close(){
        if(eq!=null){eq.release();eq=null;}
    }
}
