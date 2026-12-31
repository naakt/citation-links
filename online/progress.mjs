import {careerProgress,readProgression,recordProgression,PROGRESSION_KEY,eligibleResearchRace} from '../public-dashboard/play/progression.mjs';
import {achievementProgress,readAchievements,recordAchievements,ACHIEVEMENTS_KEY} from '../public-dashboard/play/achievements.mjs';

// A server-owned storage facade reuses the bounded Lite progression rules.
// No endpoint accepts XP, badge flags, names, routes or storage payloads.
export function initProgress(db){
  db.exec('CREATE TABLE IF NOT EXISTS progress(player TEXT PRIMARY KEY REFERENCES players(name) ON DELETE CASCADE, version TEXT NOT NULL, career TEXT, achievements TEXT)');
}
function storage(db,player,version){
  const row=db.prepare('SELECT career,achievements FROM progress WHERE player=? AND version=?').get(player,version);
  const values=new Map([[PROGRESSION_KEY,row?.career??null],[ACHIEVEMENTS_KEY,row?.achievements??null]]);
  return {getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v),save(){
    db.prepare('INSERT INTO progress(player,version,career,achievements) VALUES(?,?,?,?) ON CONFLICT(player) DO UPDATE SET version=excluded.version,career=excluded.career,achievements=excluded.achievements')
      .run(player,version,values.get(PROGRESSION_KEY),values.get(ACHIEVEMENTS_KEY));
  }};
}
export function updateProgress(db,player,version,race,model){
  // Tree preview is an extra source of assistance even if the player elects not to inspect.
  if(race.presentation==='tree'||!eligibleResearchRace(version,race,model))return;
  const data=storage(db,player,version);
  recordProgression(data,version,race,model);
  recordAchievements(data,version,race,model,new Date(race.startAt));
  data.save();
}
export function progressView(db,player,version){
  const data=storage(db,player,version);
  return {career:careerProgress(readProgression(data)),achievements:achievementProgress(readAchievements(data))};
}
