package space.sawn.sawnic;

public final class ListeningTest {
    private static void check(boolean value){
        if(!value)throw new AssertionError();
    }
    public static void main(String[] args){
        check(!Listening.reachedThreshold(90000,0));
        check(!Listening.reachedThreshold(90000,120001));
        check(Listening.reachedThreshold(90001,120001));

        Listening song=new Listening();
        for(int ms=0;ms<90000;ms+=200)check(!song.advance(ms,120000,true));
        check(!song.advance(89999,120000,true));
        check(song.advance(90000,120000,true));
        check(!song.advance(90200,120000,true));
        Listening restored=new Listening(song.heard,song.reported);
        restored.seek(90200);
        check(!restored.advance(90400,120000,true));

        Listening resumed=new Listening(240000,false);
        resumed.seek(240000);
        for(int ms=240000;ms<900000;ms+=200)check(!resumed.advance(ms,1200000,true));
        check(resumed.advance(900000,1200000,true));

        Listening skipped=new Listening();
        skipped.advance(500,4000,true);
        skipped.seek(3500);
        check(!skipped.advance(4000,4000,true)&&skipped.heard==1000);
        skipped.seek(0);
        check(!skipped.advance(1000,4000,false)&&skipped.heard==1000);
        check(!skipped.advance(2000,4000,true));
        check(skipped.advance(3000,4000,true));
        System.out.println("PASS 75% threshold, rounding, seeks, opt-out, long tracks, resume and duplicate prevention");
    }
}
