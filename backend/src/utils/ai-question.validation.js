function validateGeneratedQuestions(parsed, expectedCount) {
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.questions)) {
    throw new Error("AI response must contain a questions array");
  }
  if (parsed.questions.length !== expectedCount) throw new Error("AI response question count does not match requested count");

  for (const question of parsed.questions) {
    const fields = ["question", "option_a", "option_b", "option_c", "option_d", "correct_answer", "explanation"];
    for (const field of fields) {
      const value = question?.[field];
      const maxLength = field.startsWith("option_") ? 255 : field === "question" ? 2000 : field === "explanation" ? 5000 : 1;
      if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
        throw new Error(`AI question field ${field} must be a non-empty string up to ${maxLength} characters`);
      }
    }
    if (!["A", "B", "C", "D"].includes(question.correct_answer)) throw new Error("Invalid correct_answer");
    const options = [question.option_a, question.option_b, question.option_c, question.option_d]
      .map((value) => value.trim().toLocaleLowerCase());
    if (new Set(options).size !== 4) throw new Error("AI question options must be unique");
  }
  return parsed;
}

module.exports = { validateGeneratedQuestions };
