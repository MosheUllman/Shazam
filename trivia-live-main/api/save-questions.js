import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export default async function handler(req, res) {
  try {
    // GET: Retrieve the saved questions for a game.
    if (req.method === "GET") {
      const gameId = String(req.query?.gameId || "").trim();

      if (!gameId) {
        return res.status(400).json({
          success: false,
          message: "Missing game ID"
        });
      }

      const { data, error } = await supabase
        .from("questions")
        .select(
          "id, question_number, question_text, correct_answer, acceptable_alternatives"
        )
        .eq("game_id", gameId)
        .order("question_number", { ascending: true });

      if (error) throw error;

      return res.status(200).json({
        success: true,
        questions: data || []
      });
    }

    // POST: Save questions to a game.
    if (req.method !== "POST") {
      return res.status(405).json({
        success: false,
        message: "Method not allowed"
      });
    }

    const { gameId, questions } = req.body || {};

    if (!gameId) {
      return res.status(400).json({
        success: false,
        message: "Missing game ID"
      });
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "No questions were provided"
      });
    }

    if (questions.length > 500) {
      return res.status(400).json({
        success: false,
        message: "Maximum 500 questions allowed"
      });
    }

    const rows = questions.map((q, index) => ({
      game_id: gameId,
      question_number: index + 1,

      question_text: String(
        q.question_text ?? q.question ?? q.text ?? ""
      ).trim(),

      category: String(q.category ?? "General"),

      difficulty: String(q.difficulty ?? "medium"),

      answer_type: String(
        q.answer_type ?? q.answerType ?? "text"
      ),

      choices: q.choices ?? [],

      correct_answer: String(
        q.correct_answer ?? q.answer ?? q.correctAnswer ?? ""
      ).trim(),

      acceptable_alternatives: Array.isArray(q.alternatives)
        ? q.alternatives.join("\n")
        : String(
            q.acceptable_alternatives ?? q.alternatives ?? ""
          ),

      explanation: String(q.explanation ?? "")
    }));

    if (rows.some(q => !q.question_text || !q.correct_answer)) {
      return res.status(400).json({
        success: false,
        message: "Every question must have question text and a correct answer"
      });
    }

    // Confirm that the game exists.
    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("id")
      .eq("id", gameId)
      .single();

    if (gameError || !game) {
      return res.status(404).json({
        success: false,
        message: "Game not found"
      });
    }

    // Replace this game's existing question bank.
    const { error: deleteError } = await supabase
      .from("questions")
      .delete()
      .eq("game_id", gameId);

    if (deleteError) throw deleteError;

    // Insert the new questions.
    const { data, error } = await supabase
      .from("questions")
      .insert(rows)
      .select("id, question_number");

    if (error) throw error;

    return res.status(200).json({
      success: true,
      message: `${data.length} questions saved successfully`,
      count: data.length
    });

  } catch (error) {
    console.error("Save questions error:", error);

    return res.status(500).json({
      success: false,
      message: error.message || "Could not process questions"
    });
  }
}
