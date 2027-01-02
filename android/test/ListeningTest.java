package space.sawn.sawnic;

public final class ListeningTest {
    private static void check(boolean value){
        if(!value)throw new AssertionError();
    }
    public static void main(String[] args){
        check(!Listening.reachedThreshold(39600,0));
        check(!Listening.reachedThreshold(39600,120001));
        check(Listening.reachedThreshold(39601,120001));

        Listening song=new Listening();
        for(int ms=0;ms<39600;ms+=200)check(!song.advance(ms,120000));
        check(!song.advance(39599,120000));
        check(song.advance(39600,120000));
        check(!song.advance(39800,120000));
        Listening restored=new Listening(song.heard,song.reported);
        restored.seek(39800);
        check(!restored.advance(90400,120000));

        Listening resumed=new Listening(240000,false);
        resumed.seek(240000);
        for(int ms=240000;ms<396000;ms+=200)check(!resumed.advance(ms,1200000));
        check(resumed.advance(396000,1200000));

        Listening skipped=new Listening();
        skipped.advance(500,4000);
        skipped.seek(3500);
        check(!skipped.advance(4000,4000)&&skipped.heard==1000);
        skipped.seek(0);
        check(!skipped.advance(319,4000));
        check(skipped.advance(320,4000));
        check(!skipped.advance(1000,4000));
        System.out.println("PASS 33% threshold, rounding, seeks, long tracks, resume and duplicate prevention");
    }
}
