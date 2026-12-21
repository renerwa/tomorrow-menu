import { describe, expect, it } from "vitest";
import { seedDishes, seedIngredients, seedRecipes } from "@/data/seed";
import { readyRecipeNames } from "@/data/recipes";

describe("seed menu library", () => {
  it("contains 216 unique dishes with the agreed role split", () => {
    expect(seedDishes).toHaveLength(216);
    expect(new Set(seedDishes.map((dish) => dish.id)).size).toBe(216);
    expect(new Set(seedDishes.map((dish) => dish.normalizedName)).size).toBe(216);

    const counts = seedDishes.reduce<Record<string, number>>((result, dish) => {
      result[dish.role] = (result[dish.role] ?? 0) + 1;
      return result;
    }, {});
    expect(counts).toMatchObject({ meat: 122, veg: 57, soup: 24, other: 13 });
  });

  it("has a complete ingredient list for all 216 dishes", () => {
    const ready = seedDishes.filter((dish) => dish.dataStatus === "ready");
    expect(seedRecipes).toHaveLength(216);
    expect(ready).toHaveLength(216);
    expect(ready.filter((dish) => dish.role === "meat")).toHaveLength(122);
    expect(ready.filter((dish) => dish.role === "veg")).toHaveLength(57);
    expect(ready.filter((dish) => dish.role === "soup")).toHaveLength(24);
    expect(ready.filter((dish) => dish.role === "other")).toHaveLength(13);
  });

  it("adds the new dishes to the automatic recommendation pool", () => {
    const newDishes = seedDishes.filter((dish) =>
      ["土豆烧排骨", "清炒丝瓜", "香煎芋头", "肉沫青豆", "咖喱鸡", "咖喱牛肉", "干锅虾", "清炒土豆丝", "炝拌儿菜"].includes(dish.name)
    );

    expect(newDishes).toHaveLength(9);
    for (const dish of newDishes) {
      expect(dish.dataStatus, dish.name).toBe("ready");
      expect(dish.autoPlannable, dish.name).toBe(true);
      expect(readyRecipeNames[dish.name], dish.name).toBeDefined();
    }
    expect(seedDishes.filter((dish) => dish.name === "烧椒皮蛋"), "烧椒皮蛋不应重复添加").toHaveLength(1);
  });

  it("keeps the clear stir-fried potato shreds separate from the spicy version", () => {
    const dish = seedDishes.find((candidate) => candidate.name === "清炒土豆丝");
    if (!dish) throw new Error("Missing 清炒土豆丝");

    expect(dish.spiceLevel).toBe(0);
    expect(readyRecipeNames[dish.name]).not.toContain("干辣椒");
    expect(readyRecipeNames[dish.name].some((name) => /辣椒|尖椒|小米辣/.test(name))).toBe(false);
    expect(seedDishes.filter((candidate) => candidate.name === "酸辣土豆丝")).toHaveLength(1);
  });

  it("adds the requested home-style dishes to the automatic recommendation pool", () => {
    const requestedNames = ["芋儿烧鸡脚", "土豆丝", "炒豆芽"];

    for (const name of requestedNames) {
      const dish = seedDishes.find((candidate) => candidate.name === name);
      expect(dish, name).toBeDefined();
      expect(dish?.dataStatus, name).toBe("ready");
      expect(dish?.autoPlannable, name).toBe(true);
      expect(readyRecipeNames[name], name).toBeDefined();
    }

    const chickenFeet = seedDishes.find((dish) => dish.name === "芋儿烧鸡脚");
    expect(chickenFeet?.role).toBe("meat");
    expect(chickenFeet?.protein).toBe("chicken");
  });

  it("adds both shrimp dishes as light, auto-plannable meat dishes", () => {
    const requestedNames = ["滑蛋虾仁", "芦笋炒虾仁"];

    for (const name of requestedNames) {
      const dish = seedDishes.find((candidate) => candidate.name === name);
      expect(dish, name).toBeDefined();
      expect(dish?.role, name).toBe("meat");
      expect(dish?.protein, name).toBe("shrimp");
      expect(dish?.spiceLevel, name).toBe(0);
      expect(dish?.flavor, name).toBe("light");
      expect(dish?.autoPlannable, name).toBe(true);
      expect(readyRecipeNames[name], name).toBeDefined();
    }
  });

  it("adds the requested pork dishes with complete recipes", () => {
    const requestedNames = ["笋子炒肉丝", "烂肉豇豆", "蒜薹肉丝", "笋子炒腊肉"];

    for (const name of requestedNames) {
      const dish = seedDishes.find((candidate) => candidate.name === name);
      expect(dish, name).toBeDefined();
      expect(dish?.role, name).toBe("meat");
      expect(dish?.protein, name).toBe("pork");
      expect(dish?.dataStatus, name).toBe("ready");
      expect(dish?.autoPlannable, name).toBe(true);
      expect(readyRecipeNames[name], name).toBeDefined();
    }
  });

  it("adds the dry-pot glutinous duck feet as an auto-plannable duck dish", () => {
    const dish = seedDishes.find((candidate) => candidate.name === "干锅糯香鸭掌");
    if (!dish) throw new Error("Missing 干锅糯香鸭掌");

    expect(dish.role).toBe("meat");
    expect(dish.protein).toBe("duck");
    expect(dish.spiceLevel).toBe(2);
    expect(dish.flavor).toBe("rich");
    expect(dish.dataStatus).toBe("ready");
    expect(dish.autoPlannable).toBe(true);
    expect(readyRecipeNames[dish.name]).toContain("鸭掌");
  });

  it("serves the requested Sichuan-style pork dishes with pickled chili", () => {
    const newDish = seedDishes.find((dish) => dish.name === "青笋木耳肉片");
    const updatedDish = seedDishes.find((dish) => dish.name === "烂肉豇豆");
    if (!newDish) throw new Error("Missing 青笋木耳肉片");
    if (!updatedDish) throw new Error("Missing 烂肉豇豆");

    expect(seedDishes.filter((dish) => dish.name === "烂肉豇豆")).toHaveLength(1);
    expect(seedDishes.some((dish) => dish.name === "泡椒木耳肉片")).toBe(false);
    expect(newDish.id).toBe("d216");
    expect(newDish.role).toBe("meat");
    expect(newDish.protein).toBe("pork");
    expect(newDish.spiceLevel).toBe(1);
    expect(newDish.flavor).toBe("normal");
    expect(newDish.autoPlannable).toBe(true);
    expect(updatedDish.spiceLevel).toBe(1);
    expect(readyRecipeNames[newDish.name]).toContain("莴笋");
    expect(readyRecipeNames[newDish.name]).toContain("泡椒");
    expect(readyRecipeNames[updatedDish.name]).toContain("泡椒");
  });

  it("keeps ingredient ids and normalized names unique", () => {
    expect(new Set(seedIngredients.map((ingredient) => ingredient.id)).size).toBe(seedIngredients.length);
    expect(new Set(seedIngredients.map((ingredient) => ingredient.normalizedName)).size).toBe(seedIngredients.length);
  });

  it("gives every dish a complete recipe", () => {
    const ingredientIds = new Set(seedIngredients.map((ingredient) => ingredient.id));
    const recipeMap = new Map(seedRecipes.map((recipe) => [recipe.dishId, recipe.ingredientIds]));

    for (const dish of seedDishes) {
      const recipe = recipeMap.get(dish.id);
      expect(recipe, dish.name).toBeDefined();
      expect(recipe?.length, dish.name).toBeGreaterThan(0);
      expect(recipe?.every((id) => ingredientIds.has(id)), dish.name).toBe(true);
      expect(readyRecipeNames[dish.name], dish.name).toBeDefined();
    }
  });

  it("uses valid proteins for meat and keeps vegetarian dishes meat-free", () => {
    const ingredientById = new Map(seedIngredients.map((ingredient) => [ingredient.id, ingredient]));
    const recipeByDishId = new Map(seedRecipes.map((recipe) => [recipe.dishId, recipe]));

    for (const dish of seedDishes) {
      if (dish.role === "meat") {
        expect(dish.protein, dish.name).not.toBe("none");
        expect(dish.protein, dish.name).not.toBe("other");
      }
      if (dish.role === "veg") {
        expect(dish.protein, dish.name).toBe("none");
        const recipe = recipeByDishId.get(dish.id);
        expect(recipe, dish.name).toBeDefined();
        expect(
          recipe?.ingredientIds.some((id) => ingredientById.get(id)?.category === "meat"),
          dish.name
        ).toBe(false);
      }
      if (dish.role === "other") expect(dish.autoPlannable, dish.name).toBe(false);
    }
  });
});
