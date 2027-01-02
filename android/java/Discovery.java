package space.sawn.sawnic;

import java.util.*;
import org.json.*;

// The WebView can be suspended while the phone is locked. The playback
// service therefore asks Navidrome for the next songs independently.
final class Discovery {
    private final List<String> favorites;
    private final LinkedHashSet<String> skipped=new LinkedHashSet<>();
    private String latest;
    int trimmed;

    Discovery(List<String> likes){
        favorites=likes==null?new ArrayList<>():new ArrayList<>(likes);
    }
    void favorite(String id,boolean liked){
        favorites.remove(id);
        if(liked){
            favorites.add(0,id);
            skipped.remove(id);
            latest=id;
        }else if(id.equals(latest))latest=null;
    }
    void skip(String id){
        skipped.add(id);
        if(skipped.size()>30)skipped.remove(skipped.iterator().next());
    }
    List<String> sources(List<String> queue,int index){
        LinkedHashSet<String> seeds=new LinkedHashSet<>();
        if(latest!=null)seeds.add(latest);
        if(favorites.contains(queue.get(index)))seeds.add(queue.get(index));
        if(index>0)seeds.add(queue.get(index-1));
        List<String> shuffled=new ArrayList<>(favorites);
        Collections.shuffle(shuffled);
        seeds.addAll(shuffled);
        seeds.add(queue.get(index));
        seeds.removeAll(skipped);
        return new ArrayList<>(seeds).subList(0,Math.min(seeds.size(),2));
    }
    private static String take(List<String> pool,Map<String,JSONObject> tracks,String lastArtist){
        if(pool.isEmpty())return null;
        for(int i=0;i<pool.size();i++){
            if(!lastArtist.equals(tracks.get(pool.get(i)).optString("artistKey")))
                return pool.remove(i);
        }
        return pool.remove(0);
    }
    List<String> select(Library library,List<String> queue,int index,List<List<String>> results,MixTaste taste){
        Map<String,JSONObject> tracks=library.tracks;
        int from=Math.max(0,index-Math.min(60,tracks.size()/2));
        Set<String> used=new HashSet<>(queue.subList(from,queue.size()));
        used.addAll(skipped);
        LinkedHashSet<String> candidates=new LinkedHashSet<>();
        for(int i=0;i<60;i++)for(List<String> list:results)
            if(i<list.size()&&!used.contains(list.get(i))&&tracks.containsKey(list.get(i)))candidates.add(list.get(i));
        if(candidates.isEmpty())return Collections.emptyList();
        List<String> fresh=new ArrayList<>(),liked=new ArrayList<>(),other=new ArrayList<>();
        JSONArray history=library.history();
        Set<String> heard=new HashSet<>();
        for(int i=0;i<history.length();i++)heard.add(history.optString(i));
        for(String id:candidates){
            JSONObject t=tracks.get(id);
            if(favorites.contains(id))liked.add(id);
            else if(t.optInt("plays")>0||!t.optString("played").isEmpty()||heard.contains(id))other.add(id);
            else fresh.add(id);
        }
        List<String> extras=new ArrayList<>();
        for(String id:favorites)if(!used.contains(id)&&!candidates.contains(id)&&tracks.containsKey(id))extras.add(id);
        Collections.shuffle(extras);
        if(taste.focused()){
            // Score each song once. A large favorites list must not block player controls.
            if(extras.size()>100)extras=extras.subList(0,100);
            liked.addAll(extras);
            extras=Collections.emptyList();
            Map<String,Integer> scores=new HashMap<>();
            for(List<String> pool:Arrays.asList(fresh,liked,other)){
                for(String id:pool)scores.put(id,taste.score(tracks.get(id)));
                pool.sort(Comparator.comparingInt(id->-scores.get(id)));
            }
        }
        List<String> picks=new ArrayList<>();
        JSONObject last=tracks.get(queue.get(queue.size()-1));
        String artist=last==null?"":last.optString("artistKey");
        while(picks.size()<7){
            String pick=null;
            int number=trimmed+queue.size()+picks.size()+1;
            boolean familiar="familiar".equals(taste.balance);
            if(!"explore".equals(taste.balance)&&(familiar?number%3!=0:number%7==0)){
                pick=take(liked,tracks,artist);
                if(pick==null)pick=take(extras,tracks,artist);
                if(pick==null&&familiar)pick=take(other,tracks,artist);
            }
            if(pick==null)pick=take(fresh,tracks,artist);
            if(pick==null)pick=take(other,tracks,artist);
            if(pick==null)pick=take(liked,tracks,artist);
            if(pick==null)break;
            picks.add(pick);
            artist=tracks.get(pick).optString("artistKey");
        }
        return picks;
    }
}
