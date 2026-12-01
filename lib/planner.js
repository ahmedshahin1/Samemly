const themes = {
  "warm minimal": ["Ivory", "Sand", "Oak", "Olive"],
  modern: ["Chalk", "Graphite", "Walnut"],
  scandinavian: ["Soft white", "Pale ash", "Sage"],
};
export function guidedPlan({brief, style, dimensions, locale}) {
  const ar = locale === "ar";
  return {
    source: "guided",
    title: ar ? "تصور مبدئي للمساحة" : "A first direction for your room",
    summary: ar ? `ينطلق التصور من طلبك: «${brief}». حافظ على الممرات واختر قطعة محورية.` :
      `Start with your brief: “${brief}” Keep circulation clear and choose one anchor piece before adding smaller accents.`,
    palette: ar ? ["أبيض دافئ", "رملي", "خشب طبيعي"] : themes[style] ?? themes["warm minimal"],
    steps: ar ? ["حدد نقطة التركيز واترك المسارات مفتوحة.", "تحقق من المقاسات ثم اجمع عينات الألوان والخامات."] :
      ["Anchor the seating or main activity around a focal point.", dimensions ? "Verify each product against your recorded dimensions." : "Measure doorways and walking clearances before ordering.", "Test finishes and paint swatches in daylight."],
  };
}
