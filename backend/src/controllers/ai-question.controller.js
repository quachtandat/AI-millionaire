const aiQuestionService = require("../services/ai-question.service");
const pool = require("../config/db");

async function generateQuestions(req, res) {
    try {

        const {
            topic,
            difficulty,
            prize_level,
            count,
            language,
            category_id
        } = req.body;

        const errors = {};
        if (typeof topic !== "string" || !topic.trim() || topic.trim().length > 200) errors.topic = "Must be a non-empty string up to 200 characters";
        if (!["easy", "medium", "hard"].includes(difficulty)) errors.difficulty = "Must be easy, medium or hard";
        const parsedLevel = prize_level;
        if (typeof parsedLevel !== "number" || !Number.isInteger(parsedLevel) || parsedLevel < 1 || parsedLevel > 15) errors.prize_level = "Must be an integer from 1 to 15";
        const parsedCount = count;
        if (typeof parsedCount !== "number" || !Number.isInteger(parsedCount) || parsedCount < 1 || parsedCount > 10) errors.count = "Must be an integer from 1 to 10";
        const parsedCategoryId = category_id;
        if (typeof parsedCategoryId !== "number" || !Number.isInteger(parsedCategoryId) || parsedCategoryId < 1) errors.category_id = "Must be a positive integer";
        if (language !== undefined && (typeof language !== "string" || !["vi", "en"].includes(language))) errors.language = "Must be vi or en";
        if (Object.keys(errors).length) return res.status(400).json({ success: false, message: "Invalid request", errors });

        const [categories] = await pool.query("SELECT id FROM categories WHERE id = ?", [parsedCategoryId]);
        if (!categories.length) return res.status(400).json({ success: false, message: "Invalid request", errors: { category_id: "Category does not exist" } });

        if ((parsedLevel <= 4 && difficulty !== "easy") || (parsedLevel >= 5 && parsedLevel <= 9 && difficulty !== "medium") || (parsedLevel >= 10 && difficulty !== "hard")) {
            return res.status(400).json({ success: false, message: "difficulty does not match prize_level", errors: { difficulty: "Does not match prize_level" } });
        }

        const result =
            await aiQuestionService.generateQuestions({
                topic: topic.trim(),
                difficulty,
                prize_level: parsedLevel,
                count: parsedCount,
                language: language || "vi"
            });

        const savedQuestions =
            await aiQuestionService.saveAIQuestions(
                result.questions,
                req.user.userId,
                parsedCategoryId,
                difficulty,
                parsedLevel
        );

        return res.status(201).json({
            success: true,
            message: "AI questions generated successfully",
            data: savedQuestions
        });

    } catch (error) {

        console.error("AI generation failed:", error.status || error.code || error.message);

        res.status(500).json({
            success: false,
            message: "AI generation failed"
        });
    }
}


async function getAIDraftQuestions(req, res) {
    try {

        const questions =
            await aiQuestionService.getAIDraftQuestions();

        res.json({
            success: true,
            data: questions
        });

    } catch (error) {

        console.error(error);

        res.status(500).json({
            success: false,
            message: "Cannot get AI draft questions"
        });
    }
}


async function approveAIQuestion(req, res) {
    try {

        const { id } = req.params;

        const question =
            await aiQuestionService.approveAIQuestion(id);

        res.json({
            success: true,
            message: "AI question approved successfully",
            data: question
        });

    } catch (error) {

        console.error(error);

        res.status(400).json({
            success: false,
            message: error.message
        });
    }
}


async function rejectAIQuestion(req, res) {
    try {
        const { id } = req.params;

        const question =
            await aiQuestionService.rejectAIQuestion(id);

        res.json({
            success: true,
            message: "AI question rejected successfully",
            data: question
        });

    } catch (error) {
        console.error(error);

        res.status(400).json({
            success: false,
            message: error.message
        });
    }
}

module.exports = {
    generateQuestions,getAIDraftQuestions,approveAIQuestion,rejectAIQuestion
};
