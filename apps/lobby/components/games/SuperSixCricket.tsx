"use client";
import { useEffect, useRef } from "react";
import * as Phaser from "phaser";

export default function SuperSixCricket() {
  const mountRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!mountRef.current) return;
    class CricketScene extends Phaser.Scene {
      ball!: Phaser.GameObjects.Arc; bat!: Phaser.GameObjects.Rectangle; scoreText!: Phaser.GameObjects.Text; wicketText!: Phaser.GameObjects.Text; message!: Phaser.GameObjects.Text; startText!: Phaser.GameObjects.Text;
      score=0; wickets=0; balls=0; playable=false; targetX=180; speed=3.5; direction=1;
      constructor(){super("CricketScene");}
      create(){
        const w=360; this.cameras.main.setBackgroundColor("#0f3b2b");
        this.add.rectangle(180,250,300,290,0x2c8a4b).setStrokeStyle(3,0x74c365); this.add.rectangle(180,250,62,290,0xcfa26e);
        this.add.text(18,16,"SUPER SIX CRICKET",{fontFamily:"Arial",fontSize:"19px",fontStyle:"bold",color:"#c8f05d"});
        this.scoreText=this.add.text(18,47,"SCORE 0",{fontFamily:"Arial",fontSize:"16px",fontStyle:"bold",color:"#ffffff"}); this.wicketText=this.add.text(230,47,"WICKETS 0/3",{fontFamily:"Arial",fontSize:"14px",fontStyle:"bold",color:"#ffffff"});
        this.ball=this.add.circle(180,100,9,0xd94736); this.bat=this.add.rectangle(180,390,12,65,0xe7d2a4).setAngle(-12);
        this.message=this.add.text(180,445,"Tap or press SPACE to hit",{fontFamily:"Arial",fontSize:"15px",color:"#ffffff",align:"center"}).setOrigin(.5);
        this.startText=this.add.text(180,245,"READY?",{fontFamily:"Arial",fontSize:"28px",fontStyle:"bold",color:"#ffffff"}).setOrigin(.5);
        this.input.keyboard?.on("keydown-SPACE",()=>this.swing()); this.input.on("pointerdown",()=>this.swing()); this.time.delayedCall(800,()=>this.newBall());
      }
      newBall(){if(this.wickets>=3)return; this.balls++; this.playable=true; this.ball.setPosition(180,110); this.targetX=120+Math.random()*120; this.speed=2.8+Math.random()*2.2; this.direction=Math.random()>.5?1:-1; this.startText.setVisible(false); this.message.setText("Watch the seam — tap at the crease");}
      swing(){if(!this.playable||this.wickets>=3)return; this.playable=false; const distance=Math.abs(this.ball.x-180); let runs=distance<18?6:distance<42?4:distance<78?1:0; if(runs===0){this.wickets++;this.message.setText("WICKET! The timing was off");} else {this.score+=runs;this.message.setText(runs===6?"SIX! Into the stands 🔥":runs===4?"BOUNDARY! Perfect timing":"Quick single");} this.scoreText.setText(`SCORE ${this.score}`);this.wicketText.setText(`WICKETS ${this.wickets}/3`); if(this.wickets>=3){this.message.setText(`INNINGS OVER — ${this.score} runs`); this.add.text(180,325,`Share score: ${this.score} runs`,{fontFamily:"Arial",fontSize:"14px",color:"#ffffff"}).setOrigin(.5).setInteractive().on("pointerdown",()=>{window.open(`https://whatsapp.com/share?text=${encodeURIComponent(`I scored ${this.score} runs in Super Six Cricket! Can you beat me? Play free here: ${window.location.origin}/game/super-six-cricket?score=${this.score}`)}`,"_blank");}); this.startText.setText("GAME OVER").setVisible(true); this.add.text(180,300,"Tap to restart",{fontFamily:"Arial",fontSize:"15px",color:"#c8f05d"}).setOrigin(.5).setInteractive().on("pointerdown",()=>this.restart());} else this.time.delayedCall(700,()=>this.newBall());}
      restart(){this.score=0;this.wickets=0;this.balls=0;this.scoreText.setText("SCORE 0");this.wicketText.setText("WICKETS 0/3");this.startText.setText("READY?").setVisible(true);this.children.list.filter((x:any)=>x.text==="Tap to restart").forEach((x:any)=>x.destroy());this.time.delayedCall(500,()=>this.newBall());}
      update(){if(!this.playable)return; this.ball.x+=this.direction*this.speed; this.ball.y+=this.speed; if(this.ball.x<100||this.ball.x>260)this.direction*=-1; if(this.ball.y>380){this.playable=false;this.wickets++;this.wicketText.setText(`WICKETS ${this.wickets}/3`);this.message.setText("WICKET! Missed the shot");if(this.wickets>=3)this.startText.setText("GAME OVER").setVisible(true);else this.time.delayedCall(700,()=>this.newBall());}}
    }
    const game=new Phaser.Game({type:Phaser.AUTO,parent:mountRef.current,width:360,height:480,backgroundColor:"#0f3b2b",scene:CricketScene,scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH}});
    return ()=>game.destroy(true);
  },[]);
  return <div ref={mountRef} className="mx-auto aspect-[3/4] w-full max-w-[360px] overflow-hidden rounded-xl" aria-label="Super Six Cricket game"/>;
}
