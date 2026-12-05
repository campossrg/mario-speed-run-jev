//! Stage encounters use simulation ticks only: no timers, network, or randomness.

use crate::{Course, Game, Horizontal, RunStatus};

pub(crate) const SLIME: i32 = 1;
pub(crate) const BAT: i32 = 2;
pub(crate) const SPIKES: i32 = 3;
pub(crate) const BOSS: i32 = 4;
pub(crate) const COIN: i32 = 5;
pub(crate) const KEY: i32 = 6;
pub(crate) const SWITCH: i32 = 7;
pub(crate) const GATE: i32 = 8;

#[derive(Clone, Copy)]
pub(crate) struct Object {
    pub kind: i32,
    pub x: i32,
    pub y: i32,
}

const fn at(kind: i32, x: i32, y: i32) -> Object {
    Object { kind, x, y }
}

impl Course {
    pub(crate) fn objects(self) -> &'static [Object] {
        const MEADOW: &[Object] = &[at(SLIME, 13, 0), at(COIN, 11, 3), at(COIN, 29, 0)];
        const CANOPY: &[Object] = &[
            at(SLIME, 11, 0),
            at(SWITCH, 20, 0),
            at(GATE, 25, 0),
            at(COIN, 34, 3),
        ];
        const GROTTO: &[Object] = &[
            at(SPIKES, 9, 0),
            at(BAT, 18, 2),
            at(COIN, 16, 5),
            at(COIN, 29, 0),
        ];
        const VAULT: &[Object] = &[
            at(KEY, 7, 0),
            at(GATE, 12, 0),
            at(SLIME, 20, 0),
            at(SPIKES, 32, 0),
            at(COIN, 38, 0),
        ];
        const FOUNDRY: &[Object] = &[
            at(SPIKES, 8, 0),
            at(SLIME, 40, 0),
            at(COIN, 23, 3),
            at(COIN, 41, 0),
        ];
        const THRONE: &[Object] = &[
            at(BOSS, 14, 0),
            at(COIN, 21, 0),
            at(BOSS, 32, 0),
            at(COIN, 39, 3),
        ];
        match self {
            Self::Meadow => MEADOW,
            Self::Canopy => CANOPY,
            Self::Grotto => GROTTO,
            Self::Vault => VAULT,
            Self::Foundry => FOUNDRY,
            Self::Throne => THRONE,
            _ => &[],
        }
    }

    pub(crate) fn checkpoint(self) -> Option<i32> {
        match self {
            Self::Meadow => Some(20),
            Self::Canopy => Some(18),
            Self::Grotto => Some(24),
            Self::Vault => Some(27),
            Self::Foundry => Some(27),
            Self::Throne => Some(22),
            _ => None,
        }
    }
}

impl Object {
    pub(crate) fn position(self, ticks: u32) -> (i32, i32) {
        let x = match self.kind {
            SLIME => self.x + [0, 1, 2, 1][(ticks as usize / 4) % 4],
            BAT => self.x + [0, -1, 0, 1][(ticks as usize / 3) % 4],
            BOSS if self.x >= 20 && ticks % 10 < 3 => self.x - 1,
            _ => self.x,
        };
        let y = if self.kind == BAT {
            self.y + ((ticks / 5) % 2) as i32
        } else {
            self.y
        };
        (x, y)
    }

    pub(crate) fn active(self, ticks: u32) -> bool {
        match self.kind {
            // The first knight guards the first two ticks; the second lunges for three.
            BOSS if self.x < 20 => ticks % 8 >= 2,
            BOSS => ticks % 10 >= 3,
            GATE => ticks % 12 >= 8,
            _ => true,
        }
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) fn needs_decision(self) -> bool {
        matches!(self.kind, SLIME | BAT | SPIKES | BOSS | GATE)
    }
}

impl Game {
    pub fn coins(&self) -> u32 {
        self.coins
    }

    pub fn checkpoint_reached(&self) -> bool {
        self.checkpoint_reached
    }

    /// Checkpoint practice is a new run, not part of a time-trial replay.
    pub fn retry_checkpoint(&mut self) -> bool {
        let Some(x) = self.course.checkpoint().filter(|_| self.checkpoint_reached) else {
            return false;
        };
        self.reset();
        self.player_x = x;
        self.player_y = self.platform_at(x).map_or(0, |p| p.y);
        self.checkpoint_reached = true;
        for (i, object) in self.course.objects().iter().enumerate() {
            if object.x < x {
                self.done_objects |= 1 << i;
            }
        }
        self.unlocked_gate = self
            .course
            .objects()
            .iter()
            .any(|o| o.x < x && matches!(o.kind, SWITCH | KEY));
        true
    }

    pub(crate) fn done(&self, index: usize) -> bool {
        self.done_objects & (1 << index) != 0
    }

    #[cfg(any(test, target_arch = "wasm32"))]
    pub(crate) fn next_encounter(&self, within: i32) -> Option<(usize, Object)> {
        self.course
            .objects()
            .iter()
            .copied()
            .enumerate()
            .find(|&(i, object)| {
                let (x, _) = object.position(self.ticks);
                let distance = x - self.player_x;
                !self.done(i)
                    && object.needs_decision()
                    && distance >= -1
                    && distance <= within
                    && !(object.kind == GATE && self.unlocked_gate)
            })
    }

    pub(crate) fn all_boss_phases_cleared(&self) -> bool {
        self.course
            .objects()
            .iter()
            .enumerate()
            .all(|(i, o)| o.kind != BOSS || self.done(i))
    }

    pub(crate) fn resolve_objects(
        &mut self,
        old_x: i32,
        previous_y: i32,
        falling: bool,
        horizontal: Horizontal,
    ) {
        for (i, object) in self.course.objects().iter().copied().enumerate() {
            if self.done(i) {
                continue;
            }
            let (x, y) = object.position(self.ticks);
            if object.kind == BOSS
                && self.player_x > x
                && matches!(horizontal, Horizontal::MoveRight)
            {
                // The arena only opens when that phase is defeated.
                self.player_x = old_x;
            }
            if self.player_x != x {
                continue;
            }
            match object.kind {
                COIN if (self.player_y - y).abs() <= 1 => {
                    self.coins += 1;
                    self.done_objects |= 1 << i;
                }
                KEY | SWITCH if (self.player_y - y).abs() <= 1 => {
                    self.unlocked_gate = true;
                    self.done_objects |= 1 << i;
                }
                GATE if !self.unlocked_gate && !object.active(self.ticks) => self.player_x = old_x,
                SLIME | BAT | SPIKES | BOSS => {
                    let top = y + 1;
                    if falling
                        && previous_y >= top
                        && self.player_y <= top
                        && object.kind != SPIKES
                        && object.active(self.ticks)
                    {
                        self.done_objects |= 1 << i;
                        self.player_y = top;
                        self.vertical_velocity = 2;
                    } else if self.player_y <= top && (self.player_y >= y - 1 || previous_y >= y) {
                        self.status = RunStatus::Lost;
                    }
                }
                _ => {}
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Action;

    fn right() -> Action {
        Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: false,
        }
    }

    #[test]
    fn side_contact_loses_but_a_descending_hit_stomps_the_slime() {
        let mut game = Game::new(Course::Meadow);
        game.player_x = 12;
        game.step(right());
        assert_eq!(game.status(), RunStatus::Lost);

        let mut game = Game::new(Course::Meadow);
        game.player_x = 12;
        game.player_y = 3;
        game.vertical_velocity = -1;
        game.step(right());
        assert_eq!(game.status(), RunStatus::Playing);
        assert!(game.done(0));
        assert_eq!(game.vertical_velocity, 2);
    }

    #[test]
    fn checkpoint_restores_the_stage_at_its_practice_spawn() {
        let mut game = Game::new(Course::Vault);
        assert!(!game.retry_checkpoint());
        game.player_x = 27;
        game.step(Action::default());
        assert!(game.checkpoint_reached());
        game.status = RunStatus::Lost;
        assert!(game.retry_checkpoint());
        assert_eq!(
            (game.player_x(), game.ticks(), game.status()),
            (27, 0, RunStatus::Playing)
        );
        assert!(game.unlocked_gate);
        assert!(game.done(2)); // Patroller behind the checkpoint.
    }

    #[test]
    fn the_foundry_platform_disappears_after_the_landing_timer() {
        let mut game = Game::new(Course::Foundry);
        game.player_x = 20;
        game.step(Action::default());
        assert!(game.platform_at(20).is_some());
        for _ in 0..12 {
            game.step(Action::default());
        }
        assert!(game.platform_at(20).is_none());
        assert!(game.player_y() < 0);
    }
}
