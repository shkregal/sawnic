package space.sawn.sawnic;

import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONObject;

// The playback service can outlive the WebView. Keep the same tag and
// tempo preferences when the queue refills with the screen locked.
final class MixTaste {
    private static final Pattern slowTitle=Pattern.compile("slowed|slow version|замедлен");
    private static final Pattern fastTitle=Pattern.compile("sped up|nightcore|ускоренн");
    final String balance, pace;
    final Pattern mood, title, tempo;
    private final boolean energy;
    MixTaste(JSONObject value){
        balance=value==null?"balanced":value.optString("balance","balanced");
        pace=value==null?"any":value.optString("pace","any");
        String choice=value==null?"any":value.optString("mood","any");
        energy="energy".equals(choice);
        switch(choice){
            case "energy":
                mood=Pattern.compile("energy|energetic|high.energy|power.metal|drum.?(&|and|n).?bass|dnb|hardstyle|speedcore|breakbeat|eurobeat|happy hardcore|pop.punk|workout|энерги|драйв|бодр");
                title=Pattern.compile("\\b(energy|adrenaline|workout|power up|full speed|sped up|nightcore)\\b|энерги|адреналин|ускоренн|драйв");
                break;
            case "happy":
                mood=Pattern.compile("happy|uplift|joy|feel.good|funk|disco|sunshine|вес[её]л|радост");
                title=Pattern.compile("\\b(happy|joy|sunshine|good vibes|cheerful|smile|sunny)\\b|улыб|радост|счасть|вес[ёе]л");
                break;
            case "sad":
                mood=Pattern.compile("sad|melancho|gloom|emo\\b|slowcore|darkwave|doom|blues|sorrow|груст|тоск|печал|меланх");
                title=Pattern.compile("\\b(sad|cry|crying|tears|lonely|loneliness|heartbreak|melancholy|sorrow|grief|depression)\\b|груст|меланх|тоск|одинок|одиночест|печал|сл[её]зы|плач[уеь]|депресс");
                break;
            case "relaxed":
                mood=Pattern.compile("relax|chill|ambient|calm|lo.fi|downtempo|acoustic|dream pop|lounge|спокой|эмбиент");
                title=Pattern.compile("\\b(chill|relax|sleep|serene|lullaby|ambient|calm|acoustic|lo.fi|peaceful)\\b|уснуть|тишин|спокой|колыбельн|релакс|акустик");
                break;
            case "aggressive":
                mood=Pattern.compile("aggress|angry|hardcore|metal|industrial|punk|phonk|drift|rage|агресс|панк|метал|фонк");
                title=Pattern.compile("\\b(aggressive|rage|anger|angry|hardcore|fury|phonk|violent|scream|chaos)\\b|агресс|ярост|злость|ненавист|фонк|бешен");
                break;
            case "danceable":
                mood=Pattern.compile("danc|party|club|electro|house|disco|techno|trance|edm|funk|танц|техно|хаус");
                title=Pattern.compile("\\b(rave|dance|dancing|dancefloor|disco|dancehall|club|party|techno|tango)\\b|танц|дискотек|рейв|техно|пляс");
                break;
            default: mood=null; title=null;
        }
        switch(pace){
            case "slow": tempo=Pattern.compile("ambient|slow|ballad|chill|lo.fi|downtempo|doom|lounge|эмбиент|медлен");break;
            case "medium": tempo=Pattern.compile("pop|rock|soul|hip.hop|indie|funk|поп|рок|рэп");break;
            case "fast": tempo=Pattern.compile("drum.?(&|and|n).?bass|dnb|hardcore|speed|metal|punk|techno|trance|drift|панк|техно|метал");break;
            default: tempo=null;
        }
    }
    boolean focused(){return mood!=null||tempo!=null;}
    int score(JSONObject track){
        if(!focused())return 0;
        String genre=track.optString("genre").toLowerCase(Locale.ROOT);
        int score=0;
        if(mood!=null){
            String tags=track.optString("moods").toLowerCase(Locale.ROOT);
            if(mood.matcher(tags).find())score+=6;
            else if(mood.matcher(genre).find())score+=3;
            else if(title.matcher(track.optString("name").toLowerCase(Locale.ROOT)).find())score++;
        }
        int bpm=track.optInt("bpm");
        if(energy&&tempo==null&&bpm>=135&&bpm<=240)score+=2;
        if(tempo!=null){
            if(bpm>=30&&bpm<=300)score+=pace.equals(bpm<90?"slow":bpm<125?"medium":"fast")?4:-2;
            else if(tempo.matcher(genre).find())score+=2;
            else if(pace.equals("slow")&&slowTitle.matcher(track.optString("name").toLowerCase(Locale.ROOT)).find())score++;
            else if(pace.equals("fast")&&fastTitle.matcher(track.optString("name").toLowerCase(Locale.ROOT)).find())score++;
        }
        return score;
    }
}
