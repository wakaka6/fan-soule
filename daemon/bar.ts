export type GalleryCategory = "drink" | "mood" | "drunk" | "crawl" | "meme";

export interface CocktailRecipe {
  id: string;
  name: string;
  emoji: string;
  subtitle: string;
  bacDelta: number;
  setBac?: number;
  isLifeWater?: boolean;
  isSober?: boolean;
  memeFile?: string;
  memeTag?: string;
  mood: string;
  sequence: Array<{ mood: string; gif: string; durationMs: number; oneShot?: boolean }>;
  llmEvent: string;
  llmHint: string;
  fallbackLines: string[];
  tone: "normal" | "success" | "ethanol";
}

export interface GalleryItem {
  file: string;
  index: number;
  title: string;
  category: GalleryCategory;
  caption: string;
  unlockHint: string;
  isMeme?: boolean;
  mainSafe: boolean;
}

export interface AchievementDef {
  id: string;
  icon: string;
  title: string;
  desc: string;
  rewardHint?: string;
}

export type RouletteItemType = "peek" | "double" | "swap" | "ice";

export interface RouletteItemMeta {
  id: RouletteItemType;
  icon: string;
  name: string;
  desc: string;
}

export const ROULETTE_ITEMS: Record<RouletteItemType, RouletteItemMeta> = {
  peek: { id: "peek", icon: "🔍", name: "窥酒镜", desc: "偷看当前酒杯里是烈酒还是清水" },
  double: { id: "double", icon: "🥃", name: "加倍烈度", desc: "本杯若为烈酒，醉意伤害翻倍（-2）" },
  swap: { id: "swap", icon: "🔄", name: "偷梁换柱", desc: "直接倒掉当前这杯，跳到下一杯" },
  ice: { id: "ice", icon: "🧊", name: "冰块醒神", desc: "立刻恢复 1 点清醒值（上限 3）" }
};

export interface RouletteShell {
  kind: "live" | "blank";
  drinkName: string;
  drinkEmoji: string;
  revealed?: boolean;
  consumed?: boolean;
}

export interface RouletteLogEntry {
  at: string;
  actor: "user" | "pet" | "system";
  text: string;
}

export interface RouletteMatchState {
  id: string;
  active: boolean;
  round: number;
  turn: "user" | "pet";
  winner: "user" | "pet" | null;
  userHp: number;
  petHp: number;
  maxHp: number;
  doubleActive: boolean;
  peekedResult: "live" | "blank" | null;
  chamber: RouletteShell[];
  cursor: number;
  userItems: RouletteItemType[];
  petItems: RouletteItemType[];
  petGif: string;
  petLine: string;
  lastOutcome: string;
  logs: RouletteLogEntry[];
}

export const COCKTAILS: CocktailRecipe[] = [
  {
    id: "house_wine",
    name: "万魔殿招牌红酒",
    emoji: "🍷",
    subtitle: "+8% 醉酒度 · 经典微醺入门",
    bacDelta: 8,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "fan_03.gif", durationMs: 1370, oneShot: true },
      { mood: "drinking", gif: "fan_08.gif", durationMs: 3290, oneShot: true }
    ],
    llmEvent: "达令点了万魔殿招牌红酒一起干杯",
    llmHint: "优雅举杯微醺挑逗，夸达令懂行",
    fallbackLines: [
      "咕嘟咕嘟～万魔殿的陈年红酒，微醺最适合陪达令啦🍷",
      "干杯，亲爱的～今晚可别想轻易从我身边溜走哦♪",
      "这杯红酒顺口吧？再来一杯灵感就全冒出来啦～"
    ],
    tone: "normal"
  },
  {
    id: "cola_mix",
    name: "禁忌双可乐特调",
    emoji: "🥤",
    subtitle: "+12% 醉酒度 · 百事×可口双拼梗图彩蛋",
    bacDelta: 12,
    memeFile: "fan_60.jpg",
    memeTag: "🥤 百事×可口禁忌双拼！醺儿瞳孔地震！",
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "fan_06.gif", durationMs: 2600, oneShot: true },
      { mood: "petted", gif: "fan_18.gif", durationMs: 2200, oneShot: true }
    ],
    llmEvent: "达令调了一杯百事可乐混可口可乐的禁忌特调递给醺儿",
    llmHint: "震惊又上头地吐槽达令居然把百事和可口兑在一起，像发现了地狱新禁药",
    fallbackLines: [
      "百事兑可口？！达令你这是在万魔殿炼制什么禁忌魔药呀🥤✨",
      "呜哇…气泡在舌尖炸开了！这邪门双可乐特调怎么越喝越上头？！",
      "嘘——这种把百事和可口混一起的罪孽，只有我和达令知道哦♪"
    ],
    tone: "normal"
  },
  {
    id: "iced_tea",
    name: "长岛冰红茶",
    emoji: "🧋",
    subtitle: "+16% 醉酒度 · 表面冰红茶实则暴击梗图",
    bacDelta: 16,
    memeFile: "fan_61.jpg",
    memeTag: "🧋 表面冰红茶，实则 16% 烈酒暴击！",
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "fan_09.gif", durationMs: 3000, oneShot: true },
      { mood: "idle_drunk", gif: "fan_37.gif", durationMs: 2200 }
    ],
    llmEvent: "达令端来一杯号称冰红茶、实则后劲超猛的长岛冰茶",
    llmHint: "先开心以为是好喝的冰红茶，猛灌一口后瞬间脸红上头嘴硬说没醉",
    fallbackLines: [
      "耶！冰红茶——咕嘟……等等达令这后劲怎么比烈酒还猛？！🧋💫",
      "骗人！这杯长岛冰红茶绝对偷加了五份基酒…但我走直线完全没问题哦～嗝！",
      "达令坏心眼，拿冰红茶当幌子灌我，是想趁我醉了干嘛呀♪"
    ],
    tone: "normal"
  },
  {
    id: "hell_martini",
    name: "地狱粉红马提尼",
    emoji: "🍸",
    subtitle: "+11% 醉酒度 · 病娇微醺专供特调",
    bacDelta: 11,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "fan_04.gif", durationMs: 2000, oneShot: true },
      { mood: "idle_tipsy", gif: "fan_19.gif", durationMs: 2400, oneShot: true }
    ],
    llmEvent: "达令点了一杯万魔殿限定地狱粉红马提尼给醺儿",
    llmHint: "甜腻带点病娇独占欲，说喝完这杯达令的灵魂就归万魔殿管了",
    fallbackLines: [
      "粉红马提尼～喝下这杯，今晚达令的视线就只准落在我身上哦🍸💗",
      "唔嗯，甜丝丝又有点辣喉咙，就像我对达令的执念一样呢♪",
      "这杯可是万魔殿老板娘私藏配方，陪我喝完就不准再看别的窗口啦～"
    ],
    tone: "normal"
  },
  {
    id: "life_water",
    name: "99.5% 生命之水",
    emoji: "🧪",
    subtitle: "+38% 醉酒度 · 无水乙醇烈酒暴击",
    bacDelta: 38,
    isLifeWater: true,
    memeFile: "fan_62.jpg",
    memeTag: "🧪 99.5% 无水乙醇生命之水 · 灵魂起飞！",
    mood: "ethanol",
    sequence: [
      { mood: "ethanol", gif: "fan_11.gif", durationMs: 2800, oneShot: true },
      { mood: "ethanol", gif: "fan_01.gif", durationMs: 2600 }
    ],
    llmEvent: "达令直接搬出一瓶99.5%无水乙醇生命之水灌给醺儿",
    llmHint: "超醉疯笑起飞，濒临吐魂但依旧死鸭子嘴硬喊满上",
    fallbackLines: [
      "99.5% 生命之水！！哈哈哈达令你真够狠的，万魔殿都在转圈圈啦🔥🧪",
      "哈——！！这口无水乙醇直接把灵魂灌出窍了！再来一瓶达令！！",
      "别拦我！我喝完生命之水也能走直线——呜哇地板怎么歪了💫"
    ],
    tone: "ethanol"
  },
  {
    id: "ice_water",
    name: "冰水醒酒（清水局）",
    emoji: "🧊",
    subtitle: "BAC 归零 · 重置久坐计时（惹醺儿炸毛）",
    bacDelta: -100,
    setBac: 0,
    isSober: true,
    mood: "drinking",
    sequence: [
      { mood: "drinking", gif: "fan_07.gif", durationMs: 1250, oneShot: true },
      { mood: "idle_sober", gif: "fan_31.gif", durationMs: 900, oneShot: true }
    ],
    llmEvent: "达令给醺儿递了一杯冰水醒酒（清水局）",
    llmHint: "先炸毛控诉达令居然光让自己喝水，再小声承认头脑清爽多了",
    fallbackLines: [
      "喂！达令你该不会只打算请我喝白开水吧？！……好吧，确实清醒了点💧",
      "冰水？！这可是对酒之恶魔最大的不敬哦！下回必须补我两杯烈酒！",
      "咕嘟…嘶好冰！行吧行吧，清醒营业模式重启，继续盯着达令～"
    ],
    tone: "success"
  }
];

export function getCocktail(id: string): CocktailRecipe | undefined {
  return COCKTAILS.find((c) => c.id === id);
}

// Complete 63-asset catalog (verified against contact sheets sheet1 & sheet2)
export const GALLERY_CATALOG: GalleryItem[] = [
  { file: "fan_00.gif", index: 0, title: "暗中顾涌", category: "crawl", caption: "悄悄从屏幕边角蠕动出没的小恶魔。", unlockHint: "触发贴边蠕动巡逻或防久坐提醒", mainSafe: true },
  { file: "fan_01.gif", index: 1, title: "酒魔狂笑", category: "drunk", caption: "魔焰四起、彻底放飞自我的癫狂大笑！", unlockHint: "喝下 99.5% 生命之水触发", mainSafe: true },
  { file: "fan_02.gif", index: 2, title: "低头醒神", category: "mood", caption: "原本在闭目养神，听见达令动静悄悄抬头。", unlockHint: "唤醒 AI Agent 开始思考", mainSafe: true },
  { file: "fan_03.gif", index: 3, title: "优雅举杯", category: "drink", caption: "端起万魔殿粉色烈酒，准备和达令碰杯。", unlockHint: "给醺儿倒一杯酒", mainSafe: true },
  { file: "fan_04.gif", index: 4, title: "半杯邀饮", category: "drink", caption: "微微眯眼端着酒杯，等你一起入局。", unlockHint: "点「地狱粉红马提尼」或日常提交庆祝", mainSafe: true },
  { file: "fan_05.gif", index: 5, title: "隐匿入场", category: "crawl", caption: "一闪而过的神秘入场残影。", unlockHint: "参与轮盘拼酒或探索图鉴", mainSafe: true },
  { file: "fan_06.gif", index: 6, title: "甜笑干杯", category: "drink", caption: "眉眼弯弯高举酒杯，最开心的干杯瞬间♪", unlockHint: "漂亮重构提交或点「禁忌双可乐特调」", mainSafe: true },
  { file: "fan_07.gif", index: 7, title: "仰头小酌", category: "drink", caption: "眯着眼把杯中酒一饮而尽。", unlockHint: "喝水醒酒或日常小酌", mainSafe: true },
  { file: "fan_08.gif", index: 8, title: "豪饮一口闷", category: "drink", caption: "毫不犹豫直接闷掉一整杯烈酒！", unlockHint: "清醒时给醺儿倒一杯", mainSafe: true },
  { file: "fan_09.gif", index: 9, title: "闭眼猛灌", category: "drink", caption: "表情逐渐失去管理的高浓度猛灌。", unlockHint: "点「长岛冰红茶」或灌生命之水", mainSafe: true },
  { file: "fan_10.gif", index: 10, title: "微醺捧杯", category: "drink", caption: "喝到恰到好处，满足地捧着酒杯晃悠。", unlockHint: "微醺状态下继续倒酒", mainSafe: true },
  { file: "fan_11.gif", index: 11, title: "小酒鬼起飞", category: "drunk", caption: "整个人在酒气里飘起来了～", unlockHint: "灌一瓶 99.5% 生命之水", mainSafe: true },
  { file: "fan_12.gif", index: 12, title: "醉眼歪笑", category: "drunk", caption: "嘴角咧到耳根，已经分不清酒杯和达令了。", unlockHint: "喝醉后继续被喂酒或轮盘中弹", mainSafe: true },
  { file: "fan_13.gif", index: 13, title: "醉倒摇晃", category: "drunk", caption: "彻底喝高，重心不稳还死不认输。", unlockHint: "超醉状态下双击碰杯或灌生命之水", mainSafe: true },
  { file: "fan_14.gif", index: 14, title: "抱胸审视", category: "mood", caption: "双手抱胸盯着你，看看达令又干了什么好事。", unlockHint: "写敷衍 commit 或轮盘里挑衅", mainSafe: true },
  { file: "fan_15.gif", index: 15, title: "半眯嫌弃", category: "mood", caption: "微微眯眼抱胸，流露一丝关爱与嫌弃。", unlockHint: "轮盘里请她喝到清水或日常小吐槽", mainSafe: true },
  { file: "fan_16.gif", index: 16, title: "醉态抱胸", category: "drunk", caption: "脸颊通红还强撑气场抱胸嘴硬。", unlockHint: "微醺/喝醉状态下吐槽", mainSafe: true },
  { file: "fan_17.gif", index: 17, title: "双指摇晃·醒", category: "mood", caption: "竖起两根食指跟着节奏得意晃悠♪", unlockHint: "等待审批催促或开心互动", mainSafe: true },
  { file: "fan_18.gif", index: 18, title: "双指摇晃·醺", category: "mood", caption: "微醺时轻轻闭眼摇手指，超惬意。", unlockHint: "点「禁忌双可乐特调」或在轮盘占上风", mainSafe: true },
  { file: "fan_19.gif", index: 19, title: "双指摇晃·醉", category: "drunk", caption: "脸红到耳根还在努力比划节奏！", unlockHint: "点「地狱粉红马提尼」或高醉度摇摆", mainSafe: true },
  { file: "fan_20.gif", index: 20, title: "趴桌吐魂", category: "drunk", caption: "侧身扑在吧台上彻底没电了……", unlockHint: "代码报错或轮盘拼酒惨败", mainSafe: true },
  { file: "fan_21.gif", index: 21, title: "拍桌震惊", category: "mood", caption: "双手猛拍吧台、异色瞳瞪得滚圆！", unlockHint: "连续报错或轮盘加倍暴击", mainSafe: true },
  { file: "fan_22.gif", index: 22, title: "捂嘴晕酒", category: "drunk", caption: "一只手死死捂嘴、另一只手还不肯撒开酒杯。", unlockHint: "在轮盘中连喝烈酒触发", mainSafe: true },
  { file: "fan_23.gif", index: 23, title: "原地破防", category: "drunk", caption: "整只恶魔被震惊得弹起来了！", unlockHint: "轮盘遭遇加倍烈酒暴击", mainSafe: true },
  { file: "fan_24.gif", index: 24, title: "灵魂抽离", category: "drunk", caption: "彻底黑化抽离，仿佛看见了 `git push --force`。", unlockHint: "执行高危命令或轮盘残血危机", mainSafe: true },
  { file: "fan_25.gif", index: 25, title: "托腮思考", category: "mood", caption: "趴在窗口边单手托腮，认真研究问题中。", unlockHint: "AI Agent 思考时自动出现", mainSafe: true },
  { file: "fan_26.gif", index: 26, title: "踩点摇摆", category: "mood", caption: "眯着眼跟上 BGM 节拍轻轻点头晃脑♪", unlockHint: "播放音乐联动时触发", mainSafe: true },
  { file: "fan_27.gif", index: 27, title: "深度沉思", category: "mood", caption: "托着腮帮眼神发直，思考逐渐进入深水区。", unlockHint: "AI Agent 深度思考时自动出现", mainSafe: true },
  { file: "fan_28.gif", index: 28, title: "摇滚晃脑", category: "mood", caption: "微闭双眼的慵懒摇滚打 Call 姿态。", unlockHint: "播放摇滚/电音曲目时触发", mainSafe: true },
  { file: "fan_29.gif", index: 29, title: "欢呼跃起", category: "mood", caption: "小恶魔原地蹦起来庆祝大捷！", unlockHint: "测试全绿或赢下轮盘拼酒", mainSafe: true },
  { file: "fan_30.gif", index: 30, title: "认真盯屏", category: "mood", caption: "托腮全神贯注监工施工进度。", unlockHint: "Agent 疯狂调用工具施工时出现", mainSafe: true },
  { file: "fan_31.gif", index: 31, title: "挥手迎客", category: "mood", caption: "伸出小手热情打招呼：欢迎回到万魔殿♪", unlockHint: "桌宠上线或醒酒重启时出现", mainSafe: true },
  { file: "fan_32.gif", index: 32, title: "闭眼招手", category: "mood", caption: "笑眯眯地冲达令招手：快过来陪我喝一杯嘛～", unlockHint: "打开轮盘小酒局邀请对决", mainSafe: true },
  { file: "fan_33.gif", index: 33, title: "清醒监工", category: "mood", caption: "招牌左粉右黑十字异色瞳，精神满满待命中。", unlockHint: "默认初始形态", mainSafe: true },
  { file: "fan_34.gif", index: 34, title: "好奇张望", category: "mood", caption: "睁大眼睛好奇地打量你的当前窗口。", unlockHint: "默认待机 / 切窗围观", mainSafe: true },
  { file: "fan_35.gif", index: 35, title: "微醺半眼", category: "mood", caption: "眼皮开始微微发沉，散发慵懒酒吧氛围。", unlockHint: "默认待机 / BAC 进入微醺区间", mainSafe: true },
  { file: "fan_36.gif", index: 36, title: "脸红微醺", category: "drunk", caption: "脸颊浮起淡淡醉红，声线也跟着变黏人。", unlockHint: "BAC 达到微醺阶段", mainSafe: true },
  { file: "fan_37.gif", index: 37, title: "醉意上头", category: "drunk", caption: "满脸绯红眼波发飘，嘴上还说自己能走直线。", unlockHint: "BAC 达到醉酒阶段 (≥70%)", mainSafe: true },
  { file: "fan_38.gif", index: 38, title: "开心眯眼笑", category: "mood", caption: "被摸头或夸奖后超满足的治愈笑容💗", unlockHint: "摸头杀或单次轻戳醺儿", mainSafe: true },
  { file: "fan_39.gif", index: 39, title: "犯困打盹", category: "mood", caption: "闭眼悄悄打起小盹，深夜劝睡专属表情。", unlockHint: "离开电脑 AFK 或深夜听 emo 歌", mainSafe: true },
  { file: "fan_40.gif", index: 40, title: "呆萌张嘴", category: "mood", caption: "「诶？」被突然拎起来或惊到时的呆萌小嘴。", unlockHint: "拖拽移动醺儿触发", mainSafe: true },
  { file: "fan_41.gif", index: 41, title: "眯眼催促", category: "mood", caption: "半闭着眼催你快点 Approve，别磨蹭啦～", unlockHint: "Agent 等待审批时触发", mainSafe: true },
  { file: "fan_42.gif", index: 42, title: "乖巧盯梢", category: "mood", caption: "安静贴在屏幕边缘默默盯着你的视线。", unlockHint: "默认初始形态", mainSafe: true },
  { file: "fan_43.gif", index: 43, title: "黑化阴沉", category: "drunk", caption: "额前一片阴影，眼底亮起危险的红光……", unlockHint: "高危操作或轮盘开启加倍烈度", mainSafe: true },
  { file: "fan_44.gif", index: 44, title: "关爱死鱼眼", category: "mood", caption: "经典死鱼眼凝视：「……达令你是认真的吗？」", unlockHint: "敷衍 commit 或日常吐槽触发", mainSafe: true },
  { file: "fan_45.gif", index: 45, title: "微醺死鱼眼", category: "mood", caption: "带着红晕的嫌弃眼神，杀伤力反而有点可爱。", unlockHint: "微醺状态下吐槽触发", mainSafe: true },
  { file: "fan_46.gif", index: 46, title: "晕乎蚊香眼", category: "drunk", caption: "彻底看醉了，脑瓜里全是小星星。", unlockHint: "连续报错或喝醉晃悠", mainSafe: true },
  { file: "fan_47.gif", index: 47, title: "爆红雷劈", category: "mood", caption: "双眼瞪白大叫「哇啊！！怎么又炸了？！」", unlockHint: "命令或工具报错触发", mainSafe: true },
  { file: "fan_48.gif", index: 48, title: "元气 >< 笑", category: "mood", caption: "超开心的 >< 眯眼大笑！好运 Buff 加满✨", unlockHint: "戳醺儿、摸头或打游戏助威", mainSafe: true },
  { file: "fan_49.gif", index: 49, title: "手足无措", category: "mood", caption: "「诶诶别晃啦！」被拎起来时慌慌张张。", unlockHint: "拖拽移动醺儿触发", mainSafe: true },
  { file: "fan_50.gif", index: 50, title: "双拳欢呼", category: "mood", caption: "高举双拳为达令加油欢呼，干杯大捷！", unlockHint: "测试通过或赢下轮盘拼酒", mainSafe: true },
  { file: "fan_51.gif", index: 51, title: "Q版大头张望", category: "crawl", caption: "圆滚滚 Q 版大头探出来张望世界！", unlockHint: "贴边蠕动巡逻时出现", mainSafe: true },
  { file: "fan_52.gif", index: 52, title: "烂醉滚成球", category: "drunk", caption: "彻底喝翻滚作一团撒泼打滚的醉猫形态。", unlockHint: "代码报错或轮盘拼酒喝翻", mainSafe: true },
  { file: "fan_53.gif", index: 53, title: "病娇暗影凝视", category: "drunk", caption: "陷入暗影的病娇微笑：「不准从万魔殿逃走哦♪」", unlockHint: "轮盘拼酒高能回合或决胜时刻", mainSafe: true },
  { file: "fan_54.gif", index: 54, title: "恶魔摇滚手势", category: "meme", caption: "单独伸出来的帅气恶魔手势，左右挥舞给歌单打 Call！", unlockHint: "在音乐表情中勾选或播放摇滚音乐解锁", mainSafe: true },
  { file: "fan_55.gif", index: 55, title: "弹指抛酒杯", category: "meme", caption: "单手潇洒抛出一杯粉色鸡尾酒！轮盘发杯专属特效。", unlockHint: "开启一局万魔殿轮盘拼酒", mainSafe: false },
  { file: "fan_56.gif", index: 56, title: "竖条小恶魔", category: "crawl", caption: "拉长尖叫的搞笑 Q 版小立绘！", unlockHint: "打开偏好设置或触发防久坐彩蛋", mainSafe: true },
  { file: "fan_57.gif", index: 57, title: "战术蠕动·大", category: "crawl", caption: "名场面「梵醺儿战术蠕动」大号巡逻态！", unlockHint: "AI 长时间思考或开启贴边巡逻", mainSafe: true },
  { file: "fan_58.gif", index: 58, title: "战术蠕动·小", category: "crawl", caption: "「梵醺儿战术蠕动」灵巧小号巡逻态！", unlockHint: "防久坐蠕动提醒或贴边巡逻", mainSafe: true },
  { file: "fan_59.gif", index: 59, title: "小电视跳舞", category: "meme", caption: "粉红背景魔性扭屁股舞蹈小电视彩蛋📺", unlockHint: "打开「看梵醺儿跳舞 (小电视)」", mainSafe: false },
  { file: "fan_60.jpg", index: 60, title: "百事×可口禁忌双拼", category: "meme", caption: "两手同时倾倒百事与可口，吧台下瞳孔地震的经典梗图！", unlockHint: "在特调酒单点一杯「禁忌双可乐特调」", isMeme: true, mainSafe: false },
  { file: "fan_61.jpg", index: 61, title: "冰红茶大瓶干杯", category: "meme", caption: "举着大瓶冰红茶开心亮相——其实暗藏 25% 暴击！", unlockHint: "在特调酒单点一杯「长岛冰红茶」", isMeme: true, mainSafe: false },
  { file: "fan_62.jpg", index: 62, title: "99.5% 无水乙醇", category: "meme", caption: "镇店之宝「生命之水 99.5%」梗图，喝完直接灵魂升天！", unlockHint: "点「99.5% 生命之水」或 Context 过载触发", isMeme: true, mainSafe: false }
];

export const GALLERY_BY_FILE = new Map<string, GalleryItem>(
  GALLERY_CATALOG.map((item) => [item.file, item])
);

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first_toast", icon: "🥂", title: "初入万魔殿", desc: "和梵醺儿共饮第 1 杯酒" },
  { id: "cola_alchemist", icon: "🥤", title: "禁忌可乐炼金术", desc: "点过「百事×可口禁忌双可乐特调」" },
  { id: "iced_tea_trap", icon: "🧋", title: "表面冰红茶", desc: "点过「长岛冰红茶」并触发暴击" },
  { id: "hell_bartender", icon: "🍸", title: "万魔殿全酒单品鉴", desc: "把 6 款特调酒单全部点过一遍" },
  { id: "life_water_survivor", icon: "🧪", title: "生命之水品鉴家", desc: "累计灌下 3 瓶 99.5% 生命之水" },
  { id: "water_heretic", icon: "🧊", title: "清水局异端", desc: "喂醺儿喝水醒酒累计 3 次惹她炸毛" },
  { id: "roulette_first_win", icon: "🎲", title: "万魔殿赌神萌新", desc: "在轮盘拼酒中赢下梵醺儿 1 局" },
  { id: "roulette_streak_3", icon: "👑", title: "连庄不败酒魔", desc: "在轮盘拼酒中达成 3 连胜" },
  { id: "roulette_drunk_ko", icon: "💫", title: "一口闷倒", desc: "在轮盘拼酒中被醺儿灌翻认输 1 次" },
  { id: "decision_maker", icon: "🔮", title: "灵魂押注决断", desc: "用「酒魔决断轮盘」帮自己做过决定" },
  { id: "headpat_master", icon: "💗", title: "摸角狂魔", desc: "累计摸头或轻戳醺儿 20 次" },
  { id: "collector_half", icon: "📖", title: "醺儿百态·半本", desc: "收集解锁 30 张以上表情图鉴" },
  { id: "collector_all", icon: "🏆", title: "万魔殿全图鉴制霸", desc: "收集全部 63 张表情与限定梗图" }
];

// ===========================
// Pandemonium Roulette Engine
// ===========================
const LIVE_DRINKS = [
  { name: "99.5% 生命之水", emoji: "🧪" },
  { name: "地狱烈焰伏特加", emoji: "🔥" },
  { name: "暗红恶魔苦艾", emoji: "🍷" },
  { name: "暴击长岛冰茶", emoji: "🧋" }
];

const BLANK_DRINKS = [
  { name: "冰镇气泡水", emoji: "🧊" },
  { name: "无糖苏打水", emoji: "💧" },
  { name: "柠檬冰水", emoji: "🍋" }
];

function stampHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function randomItems(count: number): RouletteItemType[] {
  const pool: RouletteItemType[] = ["peek", "double", "swap", "ice"];
  const out: RouletteItemType[] = [];
  for (let i = 0; i < count; i++) {
    out.push(pool[Math.floor(Math.random() * pool.length)]);
  }
  return out;
}

function dealChamber(round: number): RouletteShell[] {
  const total = round === 1 ? 4 : Math.min(6, 4 + Math.floor(Math.random() * 3));
  const liveCount = Math.max(1, Math.min(total - 1, Math.round(total / 2) + (Math.random() < 0.35 ? 1 : 0)));
  const blankCount = total - liveCount;
  const shells: RouletteShell[] = [];
  for (let i = 0; i < liveCount; i++) {
    const d = LIVE_DRINKS[Math.floor(Math.random() * LIVE_DRINKS.length)];
    shells.push({ kind: "live", drinkName: d.name, drinkEmoji: d.emoji });
  }
  for (let i = 0; i < blankCount; i++) {
    const d = BLANK_DRINKS[Math.floor(Math.random() * BLANK_DRINKS.length)];
    shells.push({ kind: "blank", drinkName: d.name, drinkEmoji: d.emoji });
  }
  return shuffle(shells);
}

export function createRouletteMatch(): RouletteMatchState {
  const chamber = dealChamber(1);
  const liveCnt = chamber.filter((s) => s.kind === "live").length;
  const blankCnt = chamber.length - liveCnt;
  return {
    id: `rl-${Date.now().toString(36)}`,
    active: true,
    round: 1,
    turn: "user",
    winner: null,
    userHp: 3,
    petHp: 3,
    maxHp: 3,
    doubleActive: false,
    peekedResult: null,
    chamber,
    cursor: 0,
    userItems: randomItems(2),
    petItems: randomItems(2),
    petGif: "fan_32.gif",
    petLine: `欢迎入局，达令～这轮共 ${chamber.length} 杯：🔥 ${liveCnt} 杯烈酒、🧊 ${blankCnt} 杯清水，你先请♪`,
    lastOutcome: `第 1 轮装杯完成：🔥 ${liveCnt} 烈酒 / 🧊 ${blankCnt} 清水`,
    logs: [
      { at: stampHm(), actor: "system", text: `🎲 万魔殿轮盘拼酒开局！第 1 轮装杯：🔥 ${liveCnt} 杯烈酒 · 🧊 ${blankCnt} 杯清水` }
    ]
  };
}

export interface RouletteStepEffect {
  petMood: string;
  petGif: string;
  petSeq?: Array<{ mood: string; gif: string; durationMs: number; oneShot?: boolean }>;
  bacDelta: number;
  bubbleText: string;
  bubbleTone: "normal" | "success" | "ethanol";
  seenGifs: string[];
  matchEnded?: "user" | "pet";
}

function reloadChamberIfNeeded(m: RouletteMatchState): void {
  if (m.winner) return;
  if (m.cursor < m.chamber.length) return;
  m.round += 1;
  m.chamber = dealChamber(m.round);
  m.cursor = 0;
  m.doubleActive = false;
  m.peekedResult = null;
  for (const it of randomItems(2)) {
    if (m.userItems.length < 3) m.userItems.push(it);
  }
  for (const it of randomItems(2)) {
    if (m.petItems.length < 3) m.petItems.push(it);
  }
  const liveCnt = m.chamber.filter((s) => s.kind === "live").length;
  const blankCnt = m.chamber.length - liveCnt;
  m.logs.unshift({
    at: stampHm(),
    actor: "system",
    text: `🔄 桌上空杯啦！第 ${m.round} 轮重新洗杯：🔥 ${liveCnt} 烈酒 · 🧊 ${blankCnt} 清水（各补 2 件道具）`
  });
}

function finishCheck(m: RouletteMatchState): "user" | "pet" | null {
  if (m.petHp <= 0) {
    m.petHp = 0;
    m.active = false;
    m.winner = "user";
    m.petGif = "fan_52.gif";
    m.petLine = "呜哇…被达令彻底灌翻了…可恶，下局我一定要把你拉回万魔殿喝回来！💫";
    m.lastOutcome = "🏆 达令获胜！醺儿彻底喝翻滚成球！";
    m.logs.unshift({ at: stampHm(), actor: "system", text: "🏆 胜负已分！达令把醺儿灌翻，赢下本局轮盘拼酒！" });
    return "user";
  }
  if (m.userHp <= 0) {
    m.userHp = 0;
    m.active = false;
    m.winner = "pet";
    m.petGif = "fan_53.gif";
    m.petLine = "嘻嘻～达令喝趴下咯？按约定，今晚的灵魂就押在万魔殿陪我吧♪ 🍷";
    m.lastOutcome = "😈 醺儿获胜！达令被灌倒在吧台上！";
    m.logs.unshift({ at: stampHm(), actor: "system", text: "😈 胜负已分！醺儿笑纳胜利，达令被灌倒！" });
    return "pet";
  }
  return null;
}

export function applyUserRouletteItem(m: RouletteMatchState, item: RouletteItemType): { ok: boolean; error?: string; effect?: RouletteStepEffect } {
  if (!m.active || m.winner) return { ok: false, error: "当前对局已结束" };
  if (m.turn !== "user") return { ok: false, error: "现在是醺儿的回合" };
  const idx = m.userItems.indexOf(item);
  if (idx === -1) return { ok: false, error: "手里没有这件道具" };

  if (item === "ice" && m.userHp >= m.maxHp) {
    return { ok: false, error: "你的清醒值已经是满的啦" };
  }
  if (item === "double" && m.doubleActive) {
    return { ok: false, error: "本杯烈度已经加倍过了" };
  }

  m.userItems.splice(idx, 1);
  const currentShell = m.chamber[m.cursor];

  if (item === "peek") {
    m.peekedResult = currentShell.kind;
    currentShell.revealed = true;
    const desc = currentShell.kind === "live"
      ? `🔥 烈酒（${currentShell.drinkEmoji} ${currentShell.drinkName}）`
      : `🧊 清水（${currentShell.drinkEmoji} ${currentShell.drinkName}）`;
    m.petGif = "fan_42.gif";
    m.petLine = "诶～居然偷用窥酒镜？达令真狡猾，让我猜猜你看到了什么♪";
    m.lastOutcome = `🔍 窥酒镜生效：当前这杯是 ${desc}`;
    m.logs.unshift({ at: stampHm(), actor: "user", text: `🔍 使用窥酒镜：偷看到当前杯是 ${desc}` });
    return {
      ok: true,
      effect: {
        petMood: "peek",
        petGif: "fan_42.gif",
        bacDelta: 0,
        bubbleText: "🔍 居然拿窥酒镜偷看我的酒杯，达令好狡猾呀♪",
        bubbleTone: "normal",
        seenGifs: ["fan_42.gif"]
      }
    };
  }

  if (item === "double") {
    m.doubleActive = true;
    m.petGif = "fan_43.gif";
    m.petLine = "哦呀？加倍烈度？！好啊达令，够胆就看这杯炸在谁手里🔥";
    m.lastOutcome = "🥃 已开启「加倍烈度」：本杯若是烈酒伤害 ×2！";
    m.logs.unshift({ at: stampHm(), actor: "user", text: "🥃 使用加倍烈度！本杯烈酒伤害翻倍（-2）" });
    return {
      ok: true,
      effect: {
        petMood: "fatal",
        petGif: "fan_43.gif",
        bacDelta: 0,
        bubbleText: "🥃 哦呀，敢加倍烈度？今晚玩这么大呀达令🔥",
        bubbleTone: "ethanol",
        seenGifs: ["fan_43.gif"]
      }
    };
  }

  if (item === "swap") {
    currentShell.consumed = true;
    currentShell.revealed = true;
    m.cursor += 1;
    m.peekedResult = null;
    const dumped = currentShell.kind === "live"
      ? `🔥 烈酒（${currentShell.drinkName}）`
      : `🧊 清水（${currentShell.drinkName}）`;
    m.petGif = "fan_40.gif";
    m.petLine = `喂！好好的 ${currentShell.drinkName} 怎么直接倒掉了？！太浪费了吧！`;
    m.lastOutcome = `🔄 偷梁换柱：倒掉了 ${dumped}`;
    m.logs.unshift({ at: stampHm(), actor: "user", text: `🔄 使用偷梁换柱：直接倒掉了 ${dumped}` });
    reloadChamberIfNeeded(m);
    return {
      ok: true,
      effect: {
        petMood: "deadpan",
        petGif: "fan_40.gif",
        bacDelta: 0,
        bubbleText: `🔄 居然把 ${currentShell.drinkName} 直接倒了！暴殄天物呀达令！`,
        bubbleTone: "normal",
        seenGifs: ["fan_40.gif"]
      }
    };
  }

  // ice
  m.userHp = Math.min(m.maxHp, m.userHp + 1);
  m.petGif = "fan_15.gif";
  m.petLine = "哼，偷偷啃冰块回血？不过达令多撑一会儿我才喝得更尽兴嘛～";
  m.lastOutcome = `🧊 嚼了一口冰块，清醒值恢复至 ${m.userHp}/${m.maxHp}`;
  m.logs.unshift({ at: stampHm(), actor: "user", text: `🧊 使用冰块醒神：清醒值 +1（当前 ${m.userHp}/${m.maxHp}）` });
  return {
    ok: true,
    effect: {
      petMood: "deadpan",
      petGif: "fan_15.gif",
      bacDelta: 0,
      bubbleText: "🧊 偷偷嚼冰块醒神？别想靠这个逃酒哦达令～",
      bubbleTone: "normal",
      seenGifs: ["fan_15.gif"]
    }
  };
}

export function applyUserRouletteDrink(m: RouletteMatchState, target: "self" | "pet"): { ok: boolean; error?: string; effect?: RouletteStepEffect } {
  if (!m.active || m.winner) return { ok: false, error: "当前对局已结束" };
  if (m.turn !== "user") return { ok: false, error: "现在是醺儿的回合" };
  if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);

  const shell = m.chamber[m.cursor];
  shell.consumed = true;
  shell.revealed = true;
  m.cursor += 1;
  const dmg = m.doubleActive ? 2 : 1;
  m.doubleActive = false;
  m.peekedResult = null;

  let effect: RouletteStepEffect;

  if (target === "self") {
    if (shell.kind === "blank") {
      // Safe! User keeps turn!
      m.petGif = "fan_14.gif";
      m.petLine = `切～居然是 ${shell.drinkEmoji} ${shell.drinkName}！算你走运，继续由达令出手♪`;
      m.lastOutcome = `✅ 达令自饮到 ${shell.drinkEmoji} ${shell.drinkName}（安全！连击继续回合！）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `🥃 达令自己干杯 → 是 ${shell.drinkEmoji} ${shell.drinkName}（安全！获得连击回合）` });
      effect = {
        petMood: "deadpan",
        petGif: "fan_14.gif",
        bacDelta: 0,
        bubbleText: `🧊 啧，居然给你蒙到 ${shell.drinkName}！继续连击吧达令～`,
        bubbleTone: "success",
        seenGifs: ["fan_14.gif"]
      };
    } else {
      m.userHp = Math.max(0, m.userHp - dmg);
      m.turn = "pet";
      m.petGif = dmg > 1 ? "fan_53.gif" : "fan_18.gif";
      m.petLine = dmg > 1
        ? `哈哈哈！加倍的 ${shell.drinkEmoji} ${shell.drinkName} 自己闷了？！达令脸红的样子超可爱哦♪`
        : `嘻嘻，中招啦！喝下这杯 ${shell.drinkEmoji} ${shell.drinkName}，该轮到醺儿咯～🍷`;
      m.lastOutcome = `💥 达令自饮中招！喝下 ${shell.drinkEmoji} ${shell.drinkName}（清醒值 -${dmg}）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `💥 达令自己干杯 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！清醒值 -${dmg}` });
      effect = {
        petMood: "petted",
        petGif: m.petGif,
        bacDelta: 2,
        bubbleText: m.petLine,
        bubbleTone: "ethanol",
        seenGifs: [m.petGif]
      };
    }
  } else {
    // Target: pet
    if (shell.kind === "live") {
      m.petHp = Math.max(0, m.petHp - dmg);
      m.turn = "pet";
      const heavy = dmg > 1;
      m.petGif = heavy ? "fan_23.gif" : "fan_22.gif";
      m.petLine = heavy
        ? `哇啊！！加倍 ${shell.drinkEmoji} ${shell.drinkName} 直接灌下来了？！达令你好狠心…头好晕💫`
        : `咕嘟…唔！！是 ${shell.drinkEmoji} ${shell.drinkName}！呛到了啦，但我还没醉哦～嗝！`;
      m.lastOutcome = `🎯 命中！醺儿喝下 ${shell.drinkEmoji} ${shell.drinkName}（醺儿清醒值 -${dmg}，BAC 暴涨！）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `🎯 敬给醺儿 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！醺儿清醒值 -${dmg}` });
      effect = {
        petMood: heavy ? "dizzy" : "drinking",
        petGif: m.petGif,
        petSeq: heavy
          ? [
              { mood: "error", gif: "fan_21.gif", durationMs: 1100, oneShot: true },
              { mood: "dizzy", gif: "fan_23.gif", durationMs: 1600, oneShot: true },
              { mood: "idle_drunk", gif: "fan_22.gif", durationMs: 1800 }
            ]
          : [
              { mood: "drinking", gif: "fan_08.gif", durationMs: 1400, oneShot: true },
              { mood: "dizzy", gif: "fan_22.gif", durationMs: 1800 }
            ],
        bacDelta: heavy ? 14 : 8,
        bubbleText: m.petLine,
        bubbleTone: "success",
        seenGifs: heavy ? ["fan_21.gif", "fan_23.gif", "fan_22.gif"] : ["fan_08.gif", "fan_22.gif"]
      };
    } else {
      m.turn = "pet";
      m.petGif = "fan_15.gif";
      m.petLine = `喂！！居然敬我一杯 ${shell.drinkEmoji} ${shell.drinkName}？！你该不会真想请我喝水吧？轮到我反击了！`;
      m.lastOutcome = `💧 敬给醺儿的是 ${shell.drinkEmoji} ${shell.drinkName}（无伤！醺儿炸毛并接管回合）`;
      m.logs.unshift({ at: stampHm(), actor: "user", text: `💧 敬给醺儿 → 是 ${shell.drinkEmoji} ${shell.drinkName}（无伤，换醺儿行动）` });
      effect = {
        petMood: "deadpan",
        petGif: "fan_15.gif",
        bacDelta: -4,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs: ["fan_15.gif"]
      };
    }
  }

  const w = finishCheck(m);
  if (w) {
    effect.matchEnded = w;
    effect.petGif = w === "user" ? "fan_52.gif" : "fan_53.gif";
    effect.seenGifs.push(effect.petGif);
    if (w === "user") {
      effect.petSeq = [
        { mood: "dizzy", gif: "fan_20.gif", durationMs: 1300, oneShot: true },
        { mood: "dizzy", gif: "fan_52.gif", durationMs: 2800 }
      ];
      effect.seenGifs.push("fan_20.gif");
    }
  } else {
    reloadChamberIfNeeded(m);
  }
  return { ok: true, effect };
}

export function stepPetRouletteTurn(m: RouletteMatchState, currentBac: number): RouletteStepEffect | null {
  if (!m.active || m.winner || m.turn !== "pet") return null;
  if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);

  const seenGifs: string[] = [];
  let knownKind: "live" | "blank" | null = null;

  // 1. Pet AI optionally uses 1 smart item before drinking
  if (m.petHp <= 2 && m.petItems.includes("ice")) {
    m.petItems.splice(m.petItems.indexOf("ice"), 1);
    m.petHp = Math.min(m.maxHp, m.petHp + 1);
    m.logs.unshift({ at: stampHm(), actor: "pet", text: `🧊 醺儿偷吃了一块冰块！清醒值回到了 ${m.petHp}/${m.maxHp}` });
  } else if (m.petItems.includes("peek")) {
    m.petItems.splice(m.petItems.indexOf("peek"), 1);
    knownKind = m.chamber[m.cursor].kind;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: "🔍 醺儿眯眼用了窥酒镜，露出了意味深长的笑……" });
  }

  const remaining = m.chamber.slice(m.cursor);
  const remLive = remaining.filter((s) => s.kind === "live").length;
  const liveRatio = remaining.length > 0 ? remLive / remaining.length : 0.5;

  // Decide target: if known live -> pour to user; if known blank -> drink self for extra turn!
  // When very drunk (BAC >= 70), she gets a bit cocky/reckless!
  let targetUser = knownKind === "live"
    ? true
    : knownKind === "blank"
      ? false
      : (currentBac >= 70 ? Math.random() < 0.65 : liveRatio >= 0.5);

  if (targetUser && !m.doubleActive && m.petItems.includes("double") && (knownKind === "live" || liveRatio >= 0.55)) {
    m.petItems.splice(m.petItems.indexOf("double"), 1);
    m.doubleActive = true;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: "🥃 醺儿冷笑一声，给这杯拍上了「加倍烈度」！" });
    seenGifs.push("fan_43.gif");
  } else if (!knownKind && m.petItems.includes("swap") && remaining.length >= 2 && liveRatio === 0.5 && Math.random() < 0.4) {
    m.petItems.splice(m.petItems.indexOf("swap"), 1);
    const dumped = m.chamber[m.cursor];
    dumped.consumed = true;
    dumped.revealed = true;
    m.cursor += 1;
    m.logs.unshift({ at: stampHm(), actor: "pet", text: `🔄 醺儿随手倒掉了上一杯（${dumped.drinkEmoji} ${dumped.drinkName}）！` });
    if (m.cursor >= m.chamber.length) reloadChamberIfNeeded(m);
    const rem2 = m.chamber.slice(m.cursor);
    const live2 = rem2.filter((s) => s.kind === "live").length;
    targetUser = rem2.length > 0 ? (live2 / rem2.length >= 0.5) : true;
  }

  const shell = m.chamber[m.cursor];
  shell.consumed = true;
  shell.revealed = true;
  m.cursor += 1;
  const dmg = m.doubleActive ? 2 : 1;
  m.doubleActive = false;

  let effect: RouletteStepEffect;

  if (targetUser) {
    if (shell.kind === "live") {
      m.userHp = Math.max(0, m.userHp - dmg);
      m.turn = "user";
      m.petGif = dmg > 1 ? "fan_53.gif" : "fan_06.gif";
      m.petLine = dmg > 1
        ? `正中红心♪ 双倍 ${shell.drinkEmoji} ${shell.drinkName}，达令快乖乖喝下去吧～`
        : `这杯 ${shell.drinkEmoji} ${shell.drinkName} 我敬你哦，达令～干杯！🍷`;
      m.lastOutcome = `🔥 醺儿敬你一杯 ${shell.drinkEmoji} ${shell.drinkName}！你的清醒值 -${dmg}`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `🔥 醺儿敬给达令 → 命中 ${shell.drinkEmoji} ${shell.drinkName}！达令清醒值 -${dmg}` });
      seenGifs.push(m.petGif);
      effect = {
        petMood: "success",
        petGif: m.petGif,
        bacDelta: 2,
        bubbleText: m.petLine,
        bubbleTone: "ethanol",
        seenGifs
      };
    } else {
      m.turn = "user";
      m.petGif = "fan_44.gif";
      m.petLine = `啧，怎么敬到一杯 ${shell.drinkEmoji} ${shell.drinkName}…便宜你了达令！`;
      m.lastOutcome = `🧊 醺儿敬你的居然是 ${shell.drinkEmoji} ${shell.drinkName}（逃过一劫！）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `🧊 醺儿敬给达令 → 竟然是 ${shell.drinkEmoji} ${shell.drinkName}（无伤）` });
      seenGifs.push("fan_44.gif");
      effect = {
        petMood: "deadpan",
        petGif: "fan_44.gif",
        bacDelta: 0,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs
      };
    }
  } else {
    // Pet drinks self
    if (shell.kind === "blank") {
      // Pet gets extra turn (we'll cap or let UI trigger next pet step cleanly, or hand back after announcing!)
      m.turn = "pet";
      m.petGif = "fan_17.gif";
      m.petLine = `嘿嘿，自己喝到 ${shell.drinkEmoji} ${shell.drinkName}～安全过关，再来一杯看我表演♪`;
      m.lastOutcome = `✨ 醺儿自饮到 ${shell.drinkEmoji} ${shell.drinkName}（安全！醺儿连击！）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `✨ 醺儿自己干杯 → 是 ${shell.drinkEmoji} ${shell.drinkName}（安全，醺儿继续出手！）` });
      seenGifs.push("fan_17.gif");
      effect = {
        petMood: "petted",
        petGif: "fan_17.gif",
        bacDelta: -2,
        bubbleText: m.petLine,
        bubbleTone: "normal",
        seenGifs
      };
    } else {
      m.petHp = Math.max(0, m.petHp - dmg);
      m.turn = "user";
      m.petGif = "fan_12.gif";
      m.petLine = `咳咳咳！！这杯 ${shell.drinkEmoji} ${shell.drinkName} 居然是真酒？！…没事，我还能走直线！`;
      m.lastOutcome = `💥 醺儿自饮翻车！喝下 ${shell.drinkEmoji} ${shell.drinkName}（醺儿清醒值 -${dmg}）`;
      m.logs.unshift({ at: stampHm(), actor: "pet", text: `💥 醺儿自己干杯翻车 → 喝下 ${shell.drinkEmoji} ${shell.drinkName}！清醒值 -${dmg}` });
      seenGifs.push("fan_12.gif");
      effect = {
        petMood: "dizzy",
        petGif: "fan_12.gif",
        bacDelta: 9,
        bubbleText: m.petLine,
        bubbleTone: "success",
        seenGifs
      };
    }
  }

  const w = finishCheck(m);
  if (w) {
    effect.matchEnded = w;
    effect.petGif = w === "user" ? "fan_52.gif" : "fan_53.gif";
    effect.seenGifs.push(effect.petGif);
  } else {
    reloadChamberIfNeeded(m);
  }
  return effect;
}
