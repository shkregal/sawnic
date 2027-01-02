package space.sawn.sawnic;

import java.io.*;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Arrays;
import java.util.UUID;

// One small file per counted play in the server/user's private directory.
// Keep network I/O off the playback and queue storage threads.
final class PlayStore {
    private final File dir;
    PlayStore(File profile){dir=new File(profile,"plays");}

    void add(String id,long time)throws IOException{
        if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException();
        File file=new File(dir,time+"-"+UUID.randomUUID()+".play");
        File tmp=new File(file+".tmp");
        try{
            try(FileOutputStream stream=new FileOutputStream(tmp);
                DataOutputStream out=new DataOutputStream(stream)){
                out.writeUTF(id);
                stream.getFD().sync();
            }
            Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE);
        }finally{tmp.delete();}
    }

    interface Send { boolean submit(String id,long time)throws Exception; }

    // Only the single delivery worker drains the queue. A concurrent add
    // publishes a finished file atomically and schedules another pass.
    boolean drain(Send send)throws Exception{
        if(!dir.exists())return true;
        String[] files=dir.list((parent,name)->name.endsWith(".play"));
        if(files==null)throw new IOException();
        Arrays.sort(files);
        for(String name:files){
            File file=new File(dir,name);
            String id;
            try(DataInputStream in=new DataInputStream(new FileInputStream(file))){
                id=in.readUTF();
            }
            long time=Long.parseLong(name.substring(0,name.indexOf('-')));
            if(!send.submit(id,time))return false;
            Files.delete(file.toPath());
        }
        return true;
    }
}
