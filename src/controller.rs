//! Offline controller for the built-in courses.

use crate::{Action, Game, Horizontal, RunStatus};

/// Chooses an input without changing the simulation.
pub(crate) fn scripted_action(game: &Game) -> Action {
    if game.status() != RunStatus::Playing {
        return Action::default();
    }

    if game.next_encounter(7).is_some()
        && let Some(action) = search_action(game)
    {
        return action;
    }
    Action {
        horizontal: Horizontal::MoveRight,
        jump_pressed: game.is_grounded() && game.distance_to_gap() == Some(1),
    }
}

/// Near an encounter, try a bounded set of short futures using the actual physics.
fn search_action(game: &Game) -> Option<Action> {
    use std::collections::HashSet;
    let mut beam = vec![(game.clone(), Action::default())];
    let mut best = None;
    for depth in 0..14 {
        let mut next = Vec::new();
        let mut visited = HashSet::new();
        for (state, first) in beam {
            for (horizontal, jump_pressed) in [
                (Horizontal::MoveRight, false),
                (Horizontal::MoveRight, true),
                (Horizontal::Idle, false),
                (Horizontal::Idle, true),
                (Horizontal::MoveLeft, false),
            ] {
                if jump_pressed && !state.is_grounded() {
                    continue;
                }
                let action = Action {
                    horizontal,
                    jump_pressed,
                };
                let mut candidate = state.clone();
                candidate.step(action);
                let first = if depth == 0 { action } else { first };
                match candidate.status() {
                    RunStatus::Won => return Some(first),
                    RunStatus::Lost => continue,
                    RunStatus::Playing => {}
                }
                let key = (
                    candidate.player_x,
                    candidate.player_y,
                    candidate.vertical_velocity,
                    candidate.done_objects,
                );
                if visited.insert(key) {
                    let score =
                        candidate.player_x * 6 + candidate.done_objects.count_ones() as i32 * 4;
                    next.push((score, candidate, first));
                }
            }
        }
        if next.is_empty() {
            break;
        }
        next.sort_by_key(|(score, _, _)| -score);
        best = Some(next[0].2);
        beam = next
            .into_iter()
            .take(24)
            .map(|(_, game, action)| (game, action))
            .collect();
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Course;

    #[test]
    fn script_clears_every_course_and_recorded_actions_reproduce_the_run() {
        for course in [
            Course::Tutorial,
            Course::Precision,
            Course::Summit,
            Course::Meadow,
            Course::Canopy,
            Course::Grotto,
            Course::Vault,
            Course::Foundry,
            Course::Throne,
        ] {
            let mut game = Game::new(course);
            let mut tape = Vec::new();
            while game.status() == RunStatus::Playing && tape.len() < 160 {
                let action = scripted_action(&game);
                tape.push(action);
                game.step(action);
            }
            assert_eq!(
                game.status(),
                RunStatus::Won,
                "stopped at x={}, y={}, ticks={} on course {}",
                game.player_x(),
                game.player_y(),
                game.ticks(),
                course as u32
            );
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
