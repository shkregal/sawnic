package space.sawn.sawnic;

import java.io.*;
import java.nio.file.Files;
import java.util.*;

public final class PlayStoreTest {
    private static void check(boolean ok){if(!ok)throw new AssertionError();}
    public static void main(String[] args)throws Exception{
        File profile=Files.createTempDirectory("sawnic-plays-").toFile();
        PlayStore first=new PlayStore(profile);
        first.add("a",1000000000001L);
        first.add("a",1000000000002L);
        first.add("b",1000000000003L);
        check(!first.drain((id,time)->false));
        PlayStore other=new PlayStore(new File(profile,"other"));
        check(other.drain((id,time)->{throw new AssertionError();}));
        List<String> sent=new ArrayList<>();
        try{
            first.drain((id,time)->{
                if(sent.size()>0)throw new IOException("offline");
                sent.add(id+time);
                return true;
            });
            throw new AssertionError();
        }catch(IOException expected){
            check("offline".equals(expected.getMessage()));
        }
        PlayStore restart=new PlayStore(profile);
        check(restart.drain((id,time)->sent.add(id+time)));
        check(restart.drain((id,time)->{throw new AssertionError();}));
        check(sent.equals(Arrays.asList("a1000000000001","a1000000000002","b1000000000003")));
        Files.delete(new File(profile,"plays").toPath());
        Files.delete(profile.toPath());
        System.out.println("PASS offline plays, profiles, restart, original times, retry, no repeated acknowledgements");
    }
}
