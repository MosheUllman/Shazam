
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export default async function handler(req, res) {
  try {
    const gameId = req.method === "GET"
      ? req.query.gameId
      : req.body?.gameId;

    if (!gameId) {
      return res.status(400).json({
        success: false,
        message: "Game ID is required."
      });
    }

    // Retrieve saved scores
    if (req.method === "GET") {
      const { data: questions, error: questionError } = await supabase
        .from("questions")
        .select("id, question_number")
        .eq("game_id", gameId);

      if (questionError) throw questionError;

      const { data: scores, error: scoreError } = await supabase
        .from("round_scores")
        .select("player_id, question_id, score")
        .eq("game_id", gameId);

      if (scoreError) throw scoreError;

      const questionNumbers = new Map(
        (questions || []).map(q => [q.id, q.question_number])
      );

      return res.status(200).json({
        success: true,
        scores: (scores || []).map(s => ({
          playerId: s.player_id,
          questionNumber: questionNumbers.get(s.question_id),
          score: s.score
        }))
      });
    }

    // Save scores
    if (req.method !== "POST") {
      return res.status(405).json({
        success: false,
        message: "Method not allowed."
      });
    }

    const { scores } = req.body || {};

    if (!Array.isArray(scores)) {
      return res.status(400).json({
        success: false,
        message: "Scores must be an array."
      });
    }

    const { data: questions, error: questionError } = await supabase
      .from("questions")
      .select("id, question_number")
      .eq("game_id", gameId);

    if (questionError) throw questionError;

    const questionMap = new Map(
      (questions || []).map(q => [Number(q.question_number), q.id])
    );

    const records = [];
    const deletions = [];

    for (const item of scores) {
      const questionId = questionMap.get(Number(item.questionNumber));

      if (!questionId || !item.playerId) continue;

      if (
        item.score === "" ||
        item.score === null ||
        item.score === undefined
      ) {
        deletions.push({
          questionId,
          playerId: item.playerId
        });
      } else {
        const score = Number(item.score);
        if (!Number.isFinite(score)) continue;

        records.push({
          game_id: gameId,
          question_id: questionId,
          player_id: item.playerId,
          score
        });
      }
    }

    for (const item of deletions) {
      const { error } = await supabase
        .from("round_scores")
        .delete()
        .eq("game_id", gameId)
        .eq("question_id", item.questionId)
        .eq("player_id", item.playerId);

      if (error) throw error;
    }

    if (records.length) {
      const { error } = await supabase
        .from("round_scores")
        .upsert(records, {
          onConflict: "game_id,question_id,player_id"
        });

      if (error) throw error;
    }

    return res.status(200).json({
      success: true,
      message: "Scores saved successfully."
    });

  } catch (error) {
    console.error("Save scores error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not process scores.",
      details: error.message || "Unknown error."
    });
  }
}
