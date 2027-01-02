package space.sawn.sawnic;

import java.util.*;
import java.io.*;
import java.util.function.Predicate;

// Keep stable slots so shuffle can be undone even if a playlist contains
// the same song more than once or tracks are added during playback.
final class PlaybackQueue extends AbstractList<String> implements RandomAccess {
    static final int OFF=0, ALL=1, ONE=2;
    private static final class Slot {
        final String id;
        final long number;
        final boolean pinned,automatic;
        Slot(String id,long number,boolean pinned,boolean automatic){
            this.id=id;this.number=number;this.pinned=pinned;this.automatic=automatic;
        }
    }
    private final ArrayList<Slot> slots=new ArrayList<>();
    private long serial;
    boolean shuffled,autoStopped;
    int repeat;

    PlaybackQueue(List<String> songs){
        slots.ensureCapacity(songs.size());
        for(String id:songs)add(id);
    }
    @Override public int size(){return slots.size();}
    @Override public String get(int i){return slots.get(i).id;}
    @Override public boolean add(String id){return slots.add(new Slot(id,serial++,false,false));}
    @Override protected void removeRange(int a,int b){slots.subList(a,b).clear();}
    void playNext(int index,String id){
        slots.add(index+1,new Slot(id,serial++,true,false));
    }
    boolean edit(String action,int index,int from,int to){
        if("clear".equals(action)){
            slots.subList(index+1,size()).clear();
            autoStopped=true;
            return true;
        }
        if(from<=index||from>=size())return false;
        if("remove".equals(action)){
            slots.remove(from);
            if(size()==index+1)autoStopped=true;
            return true;
        }
        if(!"move".equals(action)||to<=index||to>=size()||from==to)return false;
        slots.add(to,slots.remove(from));
        return true;
    }
    void retune(int index,List<String> songs){
        List<Slot> future=slots.subList(index+1,size());
        future.removeIf(s->!s.pinned);
        Set<String> used=new HashSet<>();
        used.add(get(index));
        for(Slot slot:future)used.add(slot.id);
        for(String id:songs)if(used.add(id))add(id);
        autoStopped=false;
    }
    void addAutomatic(List<String> songs){
        for(String id:songs)slots.add(new Slot(id,serial++,false,true));
    }
    boolean stopAutomatic(int index){
        boolean changed=autoStopped;
        autoStopped=false;
        return slots.subList(index+1,size()).removeIf(s->s.automatic)||changed;
    }
    int trimHistory(int index){
        int end=index-100;
        if(end<=0)return index;
        int before=size();
        slots.subList(0,end).removeIf(s->s.automatic);
        return index-(before-size());
    }
    PlaybackQueue copy(){
        PlaybackQueue copy=new PlaybackQueue(Collections.emptyList());
        copy.slots.addAll(slots);copy.serial=serial;
        copy.shuffled=shuffled;copy.repeat=repeat;copy.autoStopped=autoStopped;
        return copy;
    }
    void write(DataOutput out)throws IOException{
        out.writeBoolean(shuffled);out.writeInt(repeat);out.writeBoolean(autoStopped);
        out.writeInt(size());
        for(Slot slot:slots){
            out.writeUTF(slot.id);out.writeLong(slot.number);
            out.writeBoolean(slot.pinned);out.writeBoolean(slot.automatic);
        }
    }
    static PlaybackQueue read(DataInput in)throws IOException{
        PlaybackQueue q=new PlaybackQueue(Collections.emptyList());
        q.shuffled=in.readBoolean();q.repeat=in.readInt();q.autoStopped=in.readBoolean();
        int count=in.readInt();
        if(count<1||q.repeat<OFF||q.repeat>ONE)throw new IOException();
        for(int i=0;i<count;i++){
            Slot slot=new Slot(in.readUTF(),in.readLong(),in.readBoolean(),in.readBoolean());
            q.slots.add(slot);
            q.serial=Math.max(q.serial,slot.number+1);
        }
        return q;
    }
    static boolean restart(String mode,boolean playing,long position){
        return "restart".equals(mode)||(!"previous".equals(mode)&&playing&&position>=3000);
    }
    int toggle(int index){
        Slot current=slots.get(index);
        shuffled=!shuffled;
        // An explicitly queued next song takes precedence over shuffle.
        List<Slot> pinned=new ArrayList<>(),suggested=new ArrayList<>();
        slots.subList(index+1,size()).removeIf(s->{
            if(s.pinned)pinned.add(s);
            if(s.automatic)suggested.add(s);
            return s.pinned||s.automatic;
        });
        if(shuffled){
            slots.remove(index);
            Collections.shuffle(slots);
            slots.add(0,current);
            slots.addAll(1,pinned);
            slots.addAll(suggested);
            return 0;
        }
        slots.sort(Comparator.comparingLong(slot->slot.number));
        int at=slots.indexOf(current);
        slots.addAll(at+1,pinned);
        slots.addAll(suggested);
        return at;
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
