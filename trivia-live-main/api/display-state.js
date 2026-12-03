
import { createClient } from "@supabase/supabase-js";

const supabase = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

export default async function handler(req, res) {
  try {
    const gameId =
      req.method === "GET" ? req.query.gameId : req.body?.gameId;

    if (!gameId) {
      return res.status(400).json({
        success: false,
        message: "Game ID is required."
      });
    }

    if (req.method === "GET") {
      const { data, error } = await supabase
        .from("game_display_state")
        .select("*")
        .eq("game_id", gameId)
        .maybeSingle();

      if (error) throw error;

      return res.status(200).json({
        success: true,
        display: data
      });
    }

    if (req.method === "POST") {
      const {
        questionNumber,
        timerDurationSeconds,
        timerStartedAt,
        timerRunning,
        timerRemainingSeconds,
        answersRevealUntil
      } = req.body || {};

      const { data, error } = await supabase
        .from("game_display_state")
        .upsert({
          game_id: gameId,
          question_number: Number(questionNumber) || 1,
          timer_duration_seconds: Number.isFinite(Number(timerDurationSeconds)) ? Math.max(0, Number(timerDurationSeconds)) : 30,
          timer_started_at: timerStartedAt || null,
          timer_running: Boolean(timerRunning),
          timer_remaining_seconds:
            Number.isFinite(Number(timerRemainingSeconds))
              ? Math.max(0, Number(timerRemainingSeconds))
              : 30,
          answers_reveal_until: answersRevealUntil || null,
          updated_at: new Date().toISOString()
        }, {
          onConflict: "game_id"
        })
        .select()
        .single();

      if (error) throw error;

      return res.status(200).json({
        success: true,
        display: data
      });
    }

    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });

  } catch (error) {
    console.error("Display state error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not process display state.",
      details: error.message
    });
  }
}
