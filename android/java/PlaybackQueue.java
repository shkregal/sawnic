package space.sawn.sawnic;

import java.util.*;
import java.util.function.Predicate;

// Keep stable slots so shuffle can be undone even if a playlist contains
// the same song more than once or tracks are added during playback.
final class PlaybackQueue extends AbstractList<String> implements RandomAccess {
    static final int OFF=0, ALL=1, ONE=2;
    private static final class Slot {
        final String id;
        final long number;
        Slot(String id,long number){this.id=id;this.number=number;}
    }
    private final ArrayList<Slot> slots=new ArrayList<>();
    private long serial;
    boolean shuffled;
    int repeat;

    PlaybackQueue(List<String> songs){
        slots.ensureCapacity(songs.size());
        for(String id:songs)add(id);
    }
    @Override public int size(){return slots.size();}
    @Override public String get(int i){return slots.get(i).id;}
    @Override public boolean add(String id){return slots.add(new Slot(id,serial++));}
    @Override protected void removeRange(int a,int b){slots.subList(a,b).clear();}
    int toggle(int index){
        Slot current=slots.get(index);
        shuffled=!shuffled;
        if(shuffled){
            slots.remove(index);
            Collections.shuffle(slots);
            slots.add(0,current);
            return 0;
        }
        slots.sort(Comparator.comparingLong(slot->slot.number));
        return slots.indexOf(current);
    }
    void shuffleAll(){
        shuffled=true;
        Collections.shuffle(slots);
    }
    int occurrence(int index){
        Slot current=slots.get(index);
        int n=0;
        for(Slot slot:slots)if(slot.number<current.number&&slot.id.equals(current.id))n++;
        return n;
    }
    int retain(int index,Predicate<String> keep,boolean keepCurrent,int direction){
        Slot selected=slots.get(index);
        int before=0,write=0;
        for(int i=0;i<slots.size();i++){
            Slot slot=slots.get(i);
            if(!(keepCurrent&&i==index)&&!keep.test(slot.id))continue;
            if(i<index)before++;
            slots.set(write++,slot);
        }
        if(write==0)return -1;
        slots.subList(write,slots.size()).clear();
        if(direction<0&&(before==write||slots.get(before)!=selected))before--;
        return (before+write)%write;
    }
    int afterCompletion(int index){
        if(repeat==ONE)return index;
        if(index+1<size())return index+1;
        return repeat==ALL?0:-1;
    }
}
