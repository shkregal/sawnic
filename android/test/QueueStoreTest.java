package space.sawn.sawnic;

import java.io.*;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Predicate;

// Standalone JDK tests. No Android framework, media player or account required.
public final class QueueStoreTest {
    private static void check(boolean value){
        if(!value)throw new AssertionError();
    }
    private static QueueStore.State load(QueueStore store,Predicate<String> available)throws Exception{
        CompletableFuture<QueueStore.State> done=new CompletableFuture<>();
        store.load(available,done::complete);
        return done.get(3,TimeUnit.SECONDS);
    }
    private static void edits(){
        PlaybackQueue q=new PlaybackQueue(Arrays.asList("a","b","b","c","d"));
        q.playNext(1,"e");
        check(q.equals(Arrays.asList("a","b","e","b","c","d")));
        check(!q.edit("move",1,2,1)&&!q.edit("remove",1,0,-1));
        check(!q.edit("remove",1,1,-1)&&!q.edit("move",1,3,6));
        check(q.edit("move",1,5,3)&&q.edit("remove",1,4,-1));
        check(q.equals(Arrays.asList("a","b","e","d","c")));
        q.addAutomatic(Arrays.asList("x","y"));
        int i=q.toggle(1);
        check(q.get(i+1).equals("e")&&q.subList(q.size()-2,q.size()).equals(Arrays.asList("x","y")));
        i=q.toggle(i);
        check(q.get(i+1).equals("e"));
        check(q.stopAutomatic(i)&&!q.contains("x")&&!q.contains("y"));
        check(q.edit("clear",i,-1,-1)&&q.autoStopped&&q.size()==i+1);
        q.playNext(i,"z");
        check(q.edit("remove",i,i+1,-1)&&q.autoStopped);
        check(!PlaybackQueue.restart("auto",true,2999)&&PlaybackQueue.restart("auto",true,3000));
        check(!PlaybackQueue.restart("auto",false,3000)&&!PlaybackQueue.restart("previous",true,5000));
        check(PlaybackQueue.restart("restart",false,0));
    }
    public static void main(String[] args)throws Exception{
        edits();
        File dir=Files.createTempDirectory("sawnic-order-").toFile();
        try{
            QueueStore store=new QueueStore(dir);
            check(load(store,id->true)==null);
            PlaybackQueue q=new PlaybackQueue(Arrays.asList("a","b","a","c"));
            q.repeat=PlaybackQueue.ONE;
            int index=q.toggle(2);
            q.playNext(index,"pinned");
            q.addAutomatic(Arrays.asList("auto1","auto2"));
            store.save(42,q,index,1,100,20,false);
            List<String> expected=new ArrayList<>(q);
            q.edit("clear",index,0,0);
            store.save(42,null,index,1,14500,3100,true);
            QueueStore.State saved=load(store,id->true);
            check(saved.queue.equals(expected)&&saved.queue.shuffled&&saved.queue.repeat==PlaybackQueue.ONE);
            check(saved.index==index&&saved.kind==1&&saved.queue.occurrence(index)==1);
            check(saved.position==14500&&saved.heard==3100&&saved.reported);
            int i=saved.queue.toggle(index);
            check(i==2&&saved.queue.get(i+1).equals("pinned"));
            check(saved.queue.stopAutomatic(i)&&!saved.queue.contains("auto1"));
            saved=load(store,id->!id.equals("a"));
            check(saved.position==0&&!saved.reported&&saved.queue.get(saved.index).equals("pinned"));
            check(load(store,id->false)==null);
            store.save(43,null,0,1,90000,0,true);
            check(load(store,id->true).position==0);
            store.save(44,q,index,-1,100,0,false);
            check(load(store,id->true).queue.autoStopped);
            Files.write(new File(dir,"queue-v1").toPath(),new byte[]{0,1,2});
            check(load(store,id->true)==null);
        }finally{
            for(File f:Objects.requireNonNull(dir.listFiles()))Files.delete(f.toPath());
            Files.delete(dir.toPath());
        }
        System.out.println("PASS edit, play next, previous modes, repeat, snapshot, recovery and pruning");
    }
}
