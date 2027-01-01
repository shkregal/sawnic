package space.sawn.sawnic;

import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.function.Predicate;

// The queue is written only on edits. Frequent progress updates write a
// separate small cursor tied to that exact queue, in the same private profile.
final class QueueStore {
    private static final ExecutorService io=Executors.newSingleThreadExecutor(r->{
        Thread thread=new Thread(r,"Sawnic queue storage");
        thread.setDaemon(true);
        return thread;
    });
    private final File order,cursor;
    QueueStore(File folder){
        order=new File(folder,"queue-v1");
        cursor=new File(folder,"cursor-v1");
    }
    static final class State {
        final PlaybackQueue queue;
        final int index,kind;
        final long position,heard;
        final boolean reported;
        State(PlaybackQueue queue,int index,int kind,long position,long heard,boolean reported){
            this.queue=queue;this.index=index;this.kind=kind;this.position=position;
            this.heard=heard;this.reported=reported;
        }
    }
    private interface Writer { void write(DataOutputStream out)throws IOException; }
    private static void write(File file,Writer writer)throws IOException{
        File tmp=new File(file+".tmp");
        try{
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(tmp)))){
                writer.write(out);
            }
            Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{tmp.delete();}
    }
    void save(long version,PlaybackQueue changed,int index,int kind,long position,long heard,boolean reported){
        PlaybackQueue snapshot=changed==null?null:changed.copy();
        io.execute(()->{
            try{
                if(snapshot!=null)write(order,out->{
                    out.writeLong(version);out.writeInt(kind);out.writeInt(index);
                    snapshot.write(out);
                });
                write(cursor,out->{
                    out.writeLong(version);out.writeInt(index);out.writeLong(position);
                    out.writeLong(heard);out.writeBoolean(reported);
                });
            }catch(IOException ignored){}
        });
    }
    void load(Predicate<String> available,Consumer<State> done){
        io.execute(()->done.accept(read(available)));
    }
    State read(Predicate<String> available){
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(order)))){
            long version=in.readLong();
            int kind=in.readInt(),index=in.readInt();
            PlaybackQueue queue=PlaybackQueue.read(in);
            long position=0,heard=0;
            boolean reported=false;
            try(DataInputStream p=new DataInputStream(new FileInputStream(cursor))){
                if(p.readLong()==version){
                    int at=p.readInt();long ms=p.readLong(),played=p.readLong();boolean sent=p.readBoolean();
                    if(at>=0&&at<queue.size()&&ms>=0&&played>=0){
                        index=at;position=ms;heard=played;reported=sent;
                    }
                }
            }catch(IOException ignored){}
            if(index<0||index>=queue.size())return null;
            boolean same=available.test(queue.get(index));
            index=queue.retain(index,available,false,1);
            if(index<0)return null;
            return new State(queue,index,kind,same?position:0,same?heard:0,same&&reported);
        }catch(IOException ignored){return null;}
    }
}
