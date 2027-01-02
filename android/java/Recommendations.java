package space.sawn.sawnic;

import java.util.*;
import org.json.*;

// Rank off the audio thread, including when the WebView is asleep. Keep a
// bounded shortlist, so a large catalog doesn't require a full sort.
final class Recommendations {
    private static final class Match {
        final String id,artist,album;
        final double score;
        Match(String id,JSONObject t,double score){
            this.id=id;this.artist=artist(t);this.album=t.optString("albumKey",t.optString("album"));this.score=score;
        }
    }
    private static String artist(JSONObject t){return t.optString("artistKey",t.optString("artist"));}
    static List<String> select(Map<String,JSONObject> tracks,List<String> recentQueue,Set<String> favorites,
            JSONArray history,Set<String> skipped,List<String> matches,MixTaste taste){
        if(recentQueue.isEmpty())return Collections.emptyList();
        JSONObject seed=tracks.get(recentQueue.get(recentQueue.size()-1));
        if(seed==null)return Collections.emptyList();
        Set<String> blocked=new HashSet<>(recentQueue),recent=new HashSet<>(),preferred=new HashSet<>();
        for(String id:favorites)if(tracks.containsKey(id))preferred.add(artist(tracks.get(id)));
        for(int i=0;i<Math.min(40,history.length());i++){
            String id=history.optString(i);
            if(i<20)recent.add(id);
            if(tracks.containsKey(id))preferred.add(artist(tracks.get(id)));
        }
        Map<String,Integer> related=new HashMap<>();
        for(int i=0;i<matches.size();i++)related.putIfAbsent(matches.get(i),Math.max(42,84-i));
        String genre=seed.optString("genre"),artist=artist(seed),album=seed.optString("albumKey",seed.optString("album"));
        PriorityQueue<Match> pool=new PriorityQueue<>(Comparator.comparingDouble(m->m.score));
        for(Map.Entry<String,JSONObject> entry:tracks.entrySet()){
            if(Thread.currentThread().isInterrupted())return Collections.emptyList();
            String id=entry.getKey();
            if(blocked.contains(id)||skipped.contains(id))continue;
            JSONObject t=entry.getValue();
            int plays=t.optInt("plays");
            double score=(!genre.isEmpty()&&genre.equalsIgnoreCase(t.optString("genre"))?35:0)
                +(artist.equals(artist(t))?22:0)+(preferred.contains(artist(t))?10:0)
                +(favorites.contains(id)?10:0)+(plays==0?8:Math.min(plays,6))
                -(recent.contains(id)?25:0)+Math.random()*20
                +related.getOrDefault(id,0)+taste.score(t)*13;
            boolean familiar=favorites.contains(id)||plays>0||recent.contains(id);
            if("explore".equals(taste.balance)&&!familiar)score+=35;
            if("familiar".equals(taste.balance)&&familiar)score+=35;
            if(pool.size()<75||score>pool.peek().score){
                if(pool.size()==75)pool.poll();
                pool.offer(new Match(id,t,score));
            }
        }
        List<String> choices=new ArrayList<>(),artists=new ArrayList<>();
        artists.add(artist);
        while(choices.size()<15&&!pool.isEmpty()){
            Match best=null;double high=Double.NEGATIVE_INFINITY;
            for(Match m:pool){
                double score=m.score-(artists.contains(m.artist)?32:0)-(album.equals(m.album)?15:0);
                if(score>high){high=score;best=m;}
            }
            pool.remove(best);choices.add(best.id);artists.add(best.artist);album=best.album;
            if(artists.size()>3)artists.remove(0);
        }
        return choices;
    }
}
