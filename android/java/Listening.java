package space.sawn.sawnic;

// One play per queue occurrence. Only media time between progress samples counts.
final class Listening {
    long heard;
    boolean reported;
    private long lastPosition;

    Listening(){}
    Listening(long heard,boolean reported){
        this.heard=heard;
        this.reported=reported;
    }
    static boolean reachedThreshold(long played,long duration){
        // Round up to the first whole millisecond at or above 33%.
        return duration>0 && played>=duration/100*33+(duration%100*33+99)/100;
    }
    void seek(long position){
        lastPosition=position;
    }
    boolean advance(long position,long duration){
        long delta=position-lastPosition;
        lastPosition=position;
        if(reported)return false;
        // The player samples every 200 ms. Ignore discontinuities in the source.
        if(delta>0&&delta<2000)heard+=delta;
        if(!reachedThreshold(heard,duration))return false;
        reported=true;
        return true;
    }
}
