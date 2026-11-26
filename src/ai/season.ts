export interface SeasonContext {
  month: number;
  season: string;
  seasonMonths: string;
  commonSeasonalVegetables: string[];
  note: string;
}

interface SeasonDefinition {
  season: string;
  months: number[];
  seasonMonths: string;
  vegetables: string[];
}

const SEASONS: SeasonDefinition[] = [
  {
    season: "春季",
    months: [3, 4, 5],
    seasonMonths: "3-5月",
    vegetables: ["竹笋", "蕨菜", "折耳根", "韭菜", "蒜薹", "豌豆尖", "油菜尖", "莴笋", "茼蒿", "豌豆"]
  },
  {
    season: "夏季",
    months: [6, 7, 8],
    seasonMonths: "6-8月",
    vegetables: [
      "丝瓜", "苦瓜", "黄瓜", "番茄", "茄子", "豆角", "四季豆", "冬瓜",
      "空心菜", "苋菜", "毛豆", "西葫芦", "青椒", "莲子", "木耳菜"
    ]
  },
  {
    season: "秋季",
    months: [9, 10, 11],
    seasonMonths: "9-11月",
    vegetables: [
      "莲藕", "山药", "南瓜", "芋儿", "花菜", "西蓝花", "芹菜", "莴笋",
      "小白菜", "白萝卜", "毛豆", "竹笋"
    ]
  },
  {
    season: "冬季",
    months: [12, 1, 2],
    seasonMonths: "12-2月",
    vegetables: ["儿菜", "白萝卜", "白菜", "莲白", "花菜", "西蓝花", "芹菜", "莴笋", "竹笋", "山药", "豌豆尖"]
  }
];

const SEASON_NOTE =
  "以下只是常见参考、不限于此列表；按中国大部分地区的常见上市期给出，产区和当年气候会造成差异，只作优先参考，不要当成硬性过滤条件。";

export function getSeasonContext(targetDate: string): SeasonContext {
  const parsedMonth = Number.parseInt(targetDate.slice(5, 7), 10);
  const month = parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : 1;
  const definition = SEASONS.find((item) => item.months.includes(month)) ?? SEASONS[0];
  return {
    month,
    season: definition.season,
    seasonMonths: definition.seasonMonths,
    commonSeasonalVegetables: definition.vegetables,
    note: SEASON_NOTE
  };
}
