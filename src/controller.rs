//! Offline controller for the built-in level.

use crate::{Action, Game, Horizontal, PLATFORMS, RunStatus};

/// Chooses an input without changing the simulation.
pub(crate) fn scripted_action(game: &Game) -> Action {
    if game.status() != RunStatus::Playing {
        return Action::default();
    }

    Action {
        horizontal: Horizontal::MoveRight,
        jump_pressed: game.is_grounded() && game.player_x() == PLATFORMS[0].right,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn script_clears_the_level_from_a_fresh_start_and_after_reset() {
        let mut game = Game::default();

        for _ in 0..2 {
            let mut ticks = 0;
            while game.status() == RunStatus::Playing && ticks < 32 {
                let action = scripted_action(&game);
                game.step(action);
                ticks += 1;
            }

            assert_eq!(game.status(), RunStatus::Won, "after {ticks} ticks");
            game.reset();
        }
    }
}
