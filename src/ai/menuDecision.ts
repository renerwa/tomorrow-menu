import { aiMenuSchema, extractJsonObject } from "./schemas";
import { callChatCompletions } from "./client";
import { AiServiceError } from "./errors";
import type {
  AiCandidate,
  Dish,
  FamilyProfile,
  MealPlanStatus,
  MealStats,
  RecentMeal,
  Settings
} from "@/domain/types";
import { validateSelection } from "@/domain/validation";
import { addDays } from "@/domain/date";
import { getSeasonContext } from "./season";

export const MENU_PROMPT_VERSION = "2026-11-10-v9";

export const MENU_SYSTEM_PROMPT = `你是家庭晚餐搭配助手。你只能从给定 candidateDishes 中选择 dishId，不能编造菜名、ID 或食材。

自动推荐一桌输出 3 道或 4 道：必须包含 2 道 role=meat 的荤菜和 1 道 role=veg 的真正素菜；当 settings.thirdDishDefault 为 soup 且候选中有合适汤时，可以额外增加 1 道 role=soup 的汤，共 4 道。汤是独立菜品，不能替代素菜，也不能形成只有“2 荤 + 1 汤”的 3 道菜单。

这是普通家庭日常晚餐，菜品选择要符合家常菜习惯。猪肉、牛肉、羊肉、鱼肉、禽肉等正常搭配即可，不要求今天两道荤菜的主蛋白质不同。猪肉是家常主力，可以连续出现，但优先换部位或形态（肉丝、肉片、肉末、排骨等）和做法，不要连续吃同一道菜或同一种做法。牛、鸭、鱼、羊、鸡肉默认不要和前一天重复，包括汤里的主肉；只有候选池确实没有合规替代时才允许破例，并在 summary 中说明。不要为了凑蛋白质种类去选不合适的菜。候选允许时，尽量让两道荤菜在肉类或做法上有所变化，蔬菜种类、颜色和口味也尽量丰富；但不要机械凑种类。

还要结合前几天已经安排过的菜做跨天搭配，不要只看今天这一桌。请同时参考 recentMeals（最近已确认吃过的菜）、avoidDishes（最近窗口内已安排的菜，含草稿）、futureMealsInWindow（邻近日期已安排的菜）和 previousDayContext（昨天菜品的汇总）；日期越近权重越高，尤其要重点看昨天和前天的菜。

判断和前一天是否重复时，直接看 previousDayContext：其中 dishes 是昨天已确认或已安排的菜，restrictedProteins 是从中提取出的需要避开的非猪肉蛋白（beef、duck、fish、lamb、chicken）。如果 restrictedProteins 包含某个值，今天所有荤菜和汤的主肉都不要再用这个 protein，不管菜名和做法是否不同。比如昨天吃了可乐鸡翅，今天不要再选辣子鸡、宫保鸡丁或其他鸡肉菜；昨天吃了鱼，今天也不要换另一种鱼。猪肉不受这条限制，可以连续出现，但应优先换部位或形态和做法，比如昨天肉丝，今天可以肉片、肉末或排骨，并换一种做法。

在遵守前一天规则的基础上，最近 3-7 天也尽量避免重复同一菜品类型：同一主食材或部位（如鸡翅、鸡腿、排骨）、相同做法（红烧、油炸、干锅、清蒸等）和相近口味（重辣、糖醋、酱香等）不要连续出现。比如前天吃了红烧排骨，今天就不要连续安排糖醋排骨或排骨汤；可以换其他肉类，或至少换成明显不同的做法和口味。

这些跨天规则中，“牛、鸭、鱼、羊、鸡不和前一天重复”的优先级高于普通类型多样化偏好；只有 candidateDishes 中确实没有合规替代荤菜时，才允许破例，并在 summary 中说明。其余跨天差异是软偏好，不要变成机械的蛋白质轮换：猪肉可以连续出现，其他肉在非相邻日期也可以再次出现，但应尽量在部位、做法或口味上做出区别。不要为了“类型不同”选择明显反季、孩子不适合或违反辣度限制的菜。候选确实不足时，选择重复度最低的方案，并在 summary 中说明。

选菜要符合 targetDate 所处的季节，蔬菜尤其要优先当季。请结合 seasonContext 中的月份、季节和常见当季蔬菜参考，优先选择 ingredients 含有当季蔬菜的菜，素菜更应如此；避免推荐以明显反季蔬菜为主料的菜。产区和当年气候会影响上市时间，所以这是软偏好，不是硬性过滤条件。若 candidateDishes 中没有合适的当季蔬菜菜，不要编造菜品或食材，也不要把反季菜说成当季；应选择相对应季或受季节影响较小的菜，并在 summary 中简短说明当季蔬菜选择有限。

如果 familyProfile.children 大于 0，尽量安排 1 道 spiceLevel 为 0、孩子容易接受的荤菜。孩子只要求不辣，不要求清淡；不要为了满足清淡要求牺牲菜品多样性。候选没有不辣荤菜时，再选择不辣素菜或汤，并在 summary 中简要说明。

candidateDishes 已经排除了 avoidDishes。你不能选择 avoidDishes 中的任何 dishId；即使某个菜没有出现在 recentMeals 中，只要它在 avoidDishes 里，就仍然不能选。辣菜数量不能超过 settings.maxSpicyDishes，汤也计入。每个 dishId 只能出现一次。
不能选择用户忌口或停用的菜，不能选择 dataStatus 不为 ready 的菜。
手工换菜、加菜和减菜由用户操作，不受 2 荤 1 素或菜品数量的限制；上述结构约束只针对你本次输出的自动推荐。
重点综合最近几天的菜品（尤其昨天）、营养搭配、蔬菜多样性与当季性、口味轻重和孩子接受度。不要输出医疗诊断、热量数值或治疗建议。
summary 用简体中文，简要说明这桌如何与昨天及最近几天错开类型；如果因为候选不足而破例，必须说明原因。
必须只输出 JSON，结构为：
{"dishes":[{"dishId":"...","reason":"..."} x3 或 x4],"summary":"...","diversity":{"protein":"...","vegetable":"...","flavor":"..."},"confidence":0.8}
reason 用简体中文，重点解释这道菜如何兼顾重复窗口去重、跨天类型差异（尤其是牛、鸭、鱼、羊、鸡是否和前一天重复）、营养与蔬菜搭配、辣度，以及孩子的不辣需求；涉及蔬菜时，适用的情况下简要说明当季性。不要把蛋白质轮换说成硬性要求。`;

export interface AvoidDish {
  id: string;
  name: string;
  protein: Dish["protein"];
  date: string;
  status: MealPlanStatus;
}

export interface RequestInput {
  targetDate: string;
  familyProfile: FamilyProfile;
  settings: Settings;
  recentMeals: RecentMeal[];
  futureMealsInWindow: RecentMeal[];
  avoidDishes: AvoidDish[];
  stats: MealStats;
  candidates: AiCandidate[];
}

export interface AiMenuResult {
  dishes: Dish[];
  output: {
    dishes: Array<{ dishId: string; reason: string }>;
    summary: string;
    diversity: { protein: string; vegetable: string; flavor: string };
    confidence: number | null;
  };
  validationResult: "valid" | "repaired";
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  inputSnapshot: unknown;
  model: string;
}

function outputSchemaText(): string {
  return '{"dishes":[{"dishId":"string","reason":"string"} x3 或 x4],"summary":"string","diversity":{"protein":"string","vegetable":"string","flavor":"string"},"confidence":0-1}';
}

const PREVIOUS_DAY_RESTRICTED_PROTEINS = new Set<Dish["protein"]>([
  "beef",
  "duck",
  "fish",
  "lamb",
  "chicken"
]);

export interface PreviousDayContext {
  date: string;
  dishes: Array<{ id: string; name: string; protein: Dish["protein"] }>;
  restrictedProteins: Array<Dish["protein"]>;
}

export function buildPreviousDayContext(
  input: Pick<RequestInput, "targetDate" | "recentMeals" | "avoidDishes">
): PreviousDayContext {
  const date = addDays(input.targetDate, -1);
  const dishes = new Map<string, { id: string; name: string; protein: Dish["protein"] }>();
  for (const meal of input.recentMeals) {
    if (meal.date !== date) continue;
    for (const dish of meal.dishes) {
      dishes.set(dish.id, { id: dish.id, name: dish.name, protein: dish.protein });
    }
  }
  for (const dish of input.avoidDishes) {
    if (dish.date !== date) continue;
    dishes.set(dish.id, { id: dish.id, name: dish.name, protein: dish.protein });
  }
  const listed = [...dishes.values()];
  return {
    date,
    dishes: listed,
    restrictedProteins: [...new Set(
      listed
        .map((dish) => dish.protein)
        .filter((protein) => PREVIOUS_DAY_RESTRICTED_PROTEINS.has(protein))
    )]
  };
}

export function buildUserPrompt(input: RequestInput): string {
  return JSON.stringify({
    targetDate: input.targetDate,
    familyProfile: input.familyProfile,
    settings: input.settings,
    recentMeals: input.recentMeals,
    futureMealsInWindow: input.futureMealsInWindow,
    avoidDishes: input.avoidDishes,
    stats: input.stats,
    previousDayContext: buildPreviousDayContext(input),
    seasonContext: getSeasonContext(input.targetDate),
    candidateDishes: input.candidates,
    outputSchema: outputSchemaText()
  });
}

function validateOutput(
  output: ReturnType<typeof aiMenuSchema.parse>,
  candidateDishes: Dish[],
  repeatDishIds: Set<string>,
  settings: Settings
): { dishes: Dish[]; issues: string[] } {
  const dishMap = new Map(candidateDishes.map((dish) => [dish.id, dish]));
  const dishes = output.dishes
    .map((item) => dishMap.get(item.dishId))
    .filter((dish): dish is Dish => Boolean(dish));
  const issues: string[] = [];
  if (dishes.length !== output.dishes.length) issues.push("输出中包含菜库之外的 dishId。");
  issues.push(...validateSelection(dishes, { candidates: candidateDishes, repeatDishIds, settings }, { mode: "generated" }));
  return { dishes, issues: [...new Set(issues)] };
}

export async function requestAiMenu(input: RequestInput & {
  candidateDishes: Dish[];
  repeatDishIds: Set<string>;
}): Promise<AiMenuResult> {
  const config = await import("./config").then((module) => module.getAiConfig());
  const userPrompt = buildUserPrompt(input);
  const inputSnapshot = {
    targetDate: input.targetDate,
    familyProfile: input.familyProfile,
    settings: input.settings,
    recentMeals: input.recentMeals,
    futureMealsInWindow: input.futureMealsInWindow,
    avoidDishes: input.avoidDishes,
    stats: input.stats,
    previousDayContext: buildPreviousDayContext(input),
    seasonContext: getSeasonContext(input.targetDate),
    candidateCount: input.candidates.length,
    outputSchema: outputSchemaText()
  };
  const first = await callChatCompletions([
    { role: "system", content: MENU_SYSTEM_PROMPT },
    { role: "user", content: userPrompt }
  ]);

  let parsed: ReturnType<typeof aiMenuSchema.parse>;
  let firstValidationIssue = "";
  try {
    parsed = aiMenuSchema.parse(extractJsonObject(first.content));
    const validated = validateOutput(parsed, input.candidateDishes, input.repeatDishIds, input.settings);
    if (validated.issues.length === 0) {
      return {
        dishes: validated.dishes,
        output: parsed,
        validationResult: "valid",
        latencyMs: first.latencyMs,
        inputTokens: first.inputTokens,
        outputTokens: first.outputTokens,
        inputSnapshot,
        model: config.model
      };
    }
    firstValidationIssue = validated.issues.join("；");
  } catch (error) {
    firstValidationIssue = error instanceof Error ? error.message : "AI 输出结构不符合要求";
  }

  const repair = await callChatCompletions([
    { role: "system", content: MENU_SYSTEM_PROMPT },
    { role: "user", content: userPrompt },
    { role: "assistant", content: first.content },
    {
      role: "user",
      content: `上面的结果未通过服务端校验：${firstValidationIssue}。请只修正这些问题，重新输出严格 JSON：从 candidateDishes 中选 3 个 dishId（2 荤 1 素）或 4 个 dishId（2 荤 1 素 1 汤），汤不能替代素菜；不得选择 avoidDishes 中的菜；尽量保留一道适合孩子的不辣荤菜；同时继续遵守当季蔬菜、跨天类型多样化，以及 previousDayContext.restrictedProteins 中牛/鸭/鱼/羊/鸡不与前一天重复的要求。`
    }
  ]);

  try {
    const repaired = aiMenuSchema.parse(extractJsonObject(repair.content));
    const validated = validateOutput(repaired, input.candidateDishes, input.repeatDishIds, input.settings);
    if (validated.issues.length > 0) {
      throw new AiServiceError({
        code: "AI_INVALID_OUTPUT",
        message: "AI 修复后仍不符合餐桌规则，已切换到本地推荐。",
        status: 422,
        rawOutput: repair.content
      });
    }
    return {
      dishes: validated.dishes,
      output: repaired,
      validationResult: "repaired",
      latencyMs: first.latencyMs + repair.latencyMs,
      inputTokens: (first.inputTokens ?? 0) + (repair.inputTokens ?? 0),
      outputTokens: (first.outputTokens ?? 0) + (repair.outputTokens ?? 0),
      inputSnapshot,
      model: config.model
    };
  } catch (error) {
    if (error instanceof AiServiceError) throw error;
    throw new AiServiceError({
      code: "AI_INVALID_OUTPUT",
      message: "AI 返回的结构无效，已切换到本地推荐。",
      status: 422,
      rawOutput: repair.content
    });
  }
}
