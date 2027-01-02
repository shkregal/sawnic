package space.sawn.sawnic;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

// Run directly with the JDK, without an Android runtime or a music server.
public final class PlaybackQueueTest {
    private static void check(boolean value){
        if(!value)throw new AssertionError();
    }
    public static void main(String[] args){
        List<String> songs=Arrays.asList("a","b","a","c");
        PlaybackQueue tuned=new PlaybackQueue(songs);
        tuned.playNext(1,"pinned");
        tuned.addAutomatic(Arrays.asList("old"));
        tuned.retune(1,Arrays.asList("b","x","y","pinned","y"));
        check(tuned.equals(Arrays.asList("a","b","pinned","x","y")));
        PlaybackQueue q=new PlaybackQueue(songs);
        check(q.afterCompletion(1)==2 && q.afterCompletion(3)==-1);
        q.repeat=PlaybackQueue.ALL;
        check(q.afterCompletion(1)==2 && q.afterCompletion(3)==0);
        q.repeat=PlaybackQueue.ONE;
        check(q.afterCompletion(1)==1 && q.afterCompletion(3)==3);
        for(int i=0;i<100;i++){
            int current=q.toggle(2);
            check(q.shuffled && current==0 && q.get(current).equals("a"));
            check(q.occurrence(current)==1);
            check(q.toggle(current)==2 && !q.shuffled && q.equals(songs));
        }
        int current=q.toggle(1);
        q.addAll(Arrays.asList("d","e"));
        int kept=q.retain(current,id->!id.equals("a"),true,1);
        check(q.toggle(kept)==0 && q.equals(Arrays.asList("b","c","d","e")));
        q.shuffleAll();
        check(q.shuffled);
        String selected=q.get(1);
        check(q.get(q.toggle(1)).equals(selected));
        check(q.equals(Arrays.asList("b","c","d","e")));
        q.subList(0,1).clear();
        check(q.equals(Arrays.asList("c","d","e")));
        check(q.retain(1,id->false,false,1)==-1 && q.size()==3);
        check(q.retain(1,id->!id.equals("d"),false,-1)==0);
        check(q.equals(Arrays.asList("c","e")));
        check(q.retain(0,id->id.equals("e"),false,1)==0);
        check(q.equals(Collections.singletonList("e")));
        check(q.toggle(0)==0 && q.toggle(0)==0);
        System.out.println("PASS repeat, shuffle, duplicate slots, filtering, discovery, undo");
    }
}
