//! Offline controller for the built-in courses.

use crate::{Action, Game, Horizontal, RunStatus};

/// Chooses an input without changing the simulation.
pub(crate) fn scripted_action(game: &Game) -> Action {
    if game.status() != RunStatus::Playing {
        return Action::default();
    }

    Action {
        horizontal: Horizontal::MoveRight,
        jump_pressed: game.is_grounded() && game.distance_to_gap() == Some(1),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Course;

    #[test]
    fn script_clears_every_course_and_recorded_actions_reproduce_the_run() {
        for course in [Course::Tutorial, Course::Precision, Course::Summit] {
            let mut game = Game::new(course);
            let mut tape = Vec::new();
            while game.status() == RunStatus::Playing && tape.len() < 64 {
                let action = scripted_action(&game);
                tape.push(action);
                game.step(action);
            }
            assert_eq!(game.status(), RunStatus::Won);
            let expected = (
                game.player_x(),
                game.player_y(),
                game.ticks(),
                game.status(),
            );

            game.reset();
            for action in tape {
                game.step(action);
            }
            assert_eq!(
                (
                    game.player_x(),
                    game.player_y(),
                    game.ticks(),
                    game.status()
                ),
                expected
            );
        }
    }

    #[test]
    fn jumping_early_on_precision_falls_short() {
        let mut game = Game::new(Course::Precision);
        game.step(Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: false,
        });
        game.step(Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: true,
        });
        while game.status() == RunStatus::Playing {
            game.step(Action {
                horizontal: Horizontal::MoveRight,
                jump_pressed: false,
            });
        }
        assert_eq!(game.status(), RunStatus::Lost);
    }
}
