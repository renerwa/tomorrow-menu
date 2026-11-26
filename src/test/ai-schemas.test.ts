import { describe, expect, it } from "vitest";
import {
  MENU_PROMPT_VERSION,
  MENU_SYSTEM_PROMPT,
  buildPreviousDayContext,
  buildUserPrompt
} from "@/ai/menuDecision";
import { getSeasonContext } from "@/ai/season";
import { aiMenuSchema, extractJsonObject } from "@/ai/schemas";
import { buildMealStats } from "@/domain/stats";
import { makeSettings } from "./fixtures";

const valid = {
  dishes: [
    { dishId: "d001", reason: "补充猪肉" },
    { dishId: "d086", reason: "换成鱼" },
    { dishId: "d110", reason: "补一道清淡素菜" }
  ],
  summary: "荤菜以猪肉为主，蔬菜和口味有变化。",
  diversity: { protein: "猪肉为主，搭配鱼", vegetable: "藕丁", flavor: "清淡" },
  confidence: 0.8,
  extraField: "会被 Zod 忽略"
};

const soup = { dishId: "d120", reason: "额外配一道汤" };

describe("AI response schemas", () => {
  it("accepts valid JSON and strips unknown fields", () => {
    const parsed = aiMenuSchema.parse(valid);
    expect(parsed.dishes).toHaveLength(3);
    expect("extraField" in parsed).toBe(false);
  });

  it("accepts four dishes and rejects two or five", () => {
    expect(aiMenuSchema.parse({ ...valid, dishes: [...valid.dishes, soup] }).dishes).toHaveLength(4);
    expect(() => aiMenuSchema.parse({ ...valid, dishes: valid.dishes.slice(0, 2) })).toThrow();
    expect(() => aiMenuSchema.parse({
      ...valid,
      dishes: [...valid.dishes, soup, { dishId: "d121", reason: "多余" }]
    })).toThrow();
  });

  it("extracts JSON from a fenced response", () => {
    expect(extractJsonObject(`说明\n\n\`\`\`json\n${JSON.stringify(valid)}\n\`\`\``)).toMatchObject({
      summary: valid.summary
    });
  });

  it("documents soup, generated-count, avoid-list and non-spicy child rules in the prompt", () => {
    expect(MENU_PROMPT_VERSION).toBe("2026-11-10-v9");
    expect(MENU_SYSTEM_PROMPT).toContain("3 道或 4 道");
    expect(MENU_SYSTEM_PROMPT).toContain("汤是独立菜品，不能替代素菜");
    expect(MENU_SYSTEM_PROMPT).toContain("手工换菜、加菜和减菜");
    expect(MENU_SYSTEM_PROMPT).toContain("不受 2 荤 1 素或菜品数量的限制");
    expect(MENU_SYSTEM_PROMPT).toContain("avoidDishes");
    expect(MENU_SYSTEM_PROMPT).toContain("孩子只要求不辣");
    expect(MENU_SYSTEM_PROMPT).toContain("蔬菜尤其要优先当季");
    expect(MENU_SYSTEM_PROMPT).toContain("不要编造菜品或食材");
    expect(MENU_SYSTEM_PROMPT).toContain("跨天搭配");
    expect(MENU_SYSTEM_PROMPT).toContain("昨天吃了可乐鸡翅");
    expect(MENU_SYSTEM_PROMPT).toContain("软偏好");
    expect(MENU_SYSTEM_PROMPT).toContain("previousDayContext");
    expect(MENU_SYSTEM_PROMPT).toContain("restrictedProteins");
    expect(MENU_SYSTEM_PROMPT).toContain("猪肉是家常主力");
    expect(MENU_SYSTEM_PROMPT).toContain("肉丝、肉片、肉末、排骨");
    expect(MENU_SYSTEM_PROMPT).not.toContain("至少有一道 flavor 为 light");
    expect(MENU_SYSTEM_PROMPT).not.toContain("主蛋白质必须不同");
  });

  it("passes the avoid list separately from recently eaten meals", () => {
    const settings = makeSettings();
    const stats = buildMealStats({
      recentPlans: [],
      futurePlans: [],
      candidates: [],
      recipes: [],
      ingredients: []
    });
    const prompt = JSON.parse(buildUserPrompt({
      targetDate: "2026-11-03",
      familyProfile: { adults: 3, children: 1, childAge: 8, spiceTolerance: "微辣" },
      settings,
      recentMeals: [],
      futureMealsInWindow: [],
      avoidDishes: [
        { id: "d069", name: "可乐鸡翅", protein: "chicken", date: "2026-11-02", status: "draft" }
      ],
      stats,
      candidates: []
    })) as {
      avoidDishes: Array<{ id: string; status: string; protein: string }>;
      previousDayContext: {
        date: string;
        dishes: Array<{ id: string; protein: string }>;
        restrictedProteins: string[];
      };
      seasonContext: { month: number; season: string; commonSeasonalVegetables: string[] };
    };
    expect(prompt.avoidDishes).toEqual([
      { id: "d069", name: "可乐鸡翅", protein: "chicken", date: "2026-11-02", status: "draft" }
    ]);
    expect(prompt.previousDayContext.date).toBe("2026-11-02");
    expect(prompt.previousDayContext.restrictedProteins).toEqual(["chicken"]);
    expect(prompt.seasonContext.month).toBe(11);
    expect(prompt.seasonContext.season).toBe("秋季");
    expect(prompt.seasonContext.commonSeasonalVegetables).toContain("莲藕");
  });
});

describe("season context", () => {
  it("maps month boundaries to the intended season", () => {
    expect(getSeasonContext("2026-02-28").season).toBe("冬季");
    expect(getSeasonContext("2026-03-01").season).toBe("春季");
    expect(getSeasonContext("2026-06-01").season).toBe("夏季");
    expect(getSeasonContext("2026-09-01").season).toBe("秋季");
    expect(getSeasonContext("2026-12-01").season).toBe("冬季");
  });

  it("returns a usable seasonal vegetable reference", () => {
    const context = getSeasonContext("2026-11-10");
    expect(context.month).toBe(11);
    expect(context.commonSeasonalVegetables.length).toBeGreaterThan(5);
    expect(context.note).toContain("不限于此列表");
  });
});

describe("previous day context", () => {
  it("restricts only beef, duck, fish, lamb and chicken from yesterday", () => {
    const context = buildPreviousDayContext({
      targetDate: "2026-11-10",
      recentMeals: [{
        date: "2026-11-09",
        dishes: [
          { id: "d1", name: "青椒肉丝", role: "meat", protein: "pork" },
          { id: "d2", name: "辣子鸡", role: "meat", protein: "chicken" },
          { id: "d3", name: "土豆烧牛腩", role: "meat", protein: "beef" }
        ]
      }],
      avoidDishes: [
        { id: "d4", name: "清蒸鱼", protein: "fish", date: "2026-11-09", status: "draft" }
      ]
    });

    expect(new Set(context.restrictedProteins)).toEqual(new Set(["chicken", "beef", "fish"]));
    expect(context.restrictedProteins).not.toContain("pork");
  });
});
