//! The platformer's simulation, independent of the browser and controllers.

const GRAVITY_PER_TICK: i32 = 1;
const JUMP_VELOCITY: i32 = 4;
const FALL_LIMIT: i32 = -12;
const MAX_TICKS: u32 = 1200;

#[cfg(target_arch = "wasm32")]
use wasm_bindgen::prelude::*;

#[cfg(target_arch = "wasm32")]
mod browser;

#[cfg(any(test, target_arch = "wasm32"))]
mod controller;

struct Platform {
    left: i32,
    right: i32,
    y: i32,
}

impl Platform {
    const fn new(left: i32, right: i32, y: i32) -> Self {
        Self { left, right, y }
    }

    fn contains(&self, x: i32) -> bool {
        (self.left..=self.right).contains(&x)
    }
}

/// The selected layout. Its geometry remains fixed throughout a run.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
#[derive(Clone, Copy, Default)]
pub enum Course {
    #[default]
    Tutorial,
    Precision,
    Summit,
}

impl Course {
    fn platforms(self) -> &'static [Platform] {
        const TUTORIAL: &[Platform] = &[Platform::new(-4, 4, 0), Platform::new(8, 16, 0)];
        const PRECISION: &[Platform] = &[Platform::new(-4, 4, 0), Platform::new(11, 19, 0)];
        const SUMMIT: &[Platform] = &[
            Platform::new(-4, 4, 0),
            Platform::new(10, 17, 1),
            Platform::new(23, 32, 0),
            Platform::new(39, 47, 1),
        ];
        match self {
            Self::Tutorial => TUTORIAL,
            Self::Precision => PRECISION,
            Self::Summit => SUMMIT,
        }
    }

    fn finish_x(self) -> i32 {
        self.platforms()
            .last()
            .expect("every course has a platform")
            .right
            - 2
    }
}

fn advance_vertical(position: i32, velocity: i32) -> (i32, i32) {
    let velocity = velocity - GRAVITY_PER_TICK;
    (position + velocity, velocity)
}

// Movement is one tile per tick. Count ticks until a jump returns to platform height.
#[cfg(any(test, target_arch = "wasm32"))]
fn jump_reach(landing_height_delta: i32) -> i32 {
    let (mut height, mut velocity, mut ticks) = (0, JUMP_VELOCITY, 0);
    loop {
        (height, velocity) = advance_vertical(height, velocity);
        ticks += 1;
        if velocity < 0 && height <= landing_height_delta {
            return ticks;
        }
    }
}

/// The horizontal input for one tick.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
#[derive(Clone, Copy, Default)]
pub enum Horizontal {
    #[default]
    Idle,
    MoveRight,
    MoveLeft,
}

/// The inputs to apply together during a single simulation tick.
#[derive(Clone, Copy, Default)]
pub struct Action {
    pub horizontal: Horizontal,
    /// A new jump press, not a held key. Presses in midair are ignored.
    pub jump_pressed: bool,
}

/// Whether the current run is still in progress.
#[cfg_attr(target_arch = "wasm32", wasm_bindgen)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum RunStatus {
    #[default]
    Playing,
    Won,
    Lost,
}

/// The current simulation state.
#[derive(Default)]
pub struct Game {
    player_x: i32,
    player_y: i32,
    vertical_velocity: i32,
    status: RunStatus,
    course: Course,
    ticks: u32,
}

impl Game {
    pub fn new(course: Course) -> Self {
        Self {
            course,
            ..Self::default()
        }
    }

    pub fn ticks(&self) -> u32 {
        self.ticks
    }

    /// Returns the player's horizontal position in world units.
    pub fn player_x(&self) -> i32 {
        self.player_x
    }

    /// Returns the player's vertical position relative to the platform surface.
    pub fn player_y(&self) -> i32 {
        self.player_y
    }

    pub fn status(&self) -> RunStatus {
        self.status
    }

    pub fn reset(&mut self) {
        *self = Self::new(self.course);
    }

    /// Distance to the first missing tile after the current platform, if there is another platform ahead.
    pub fn distance_to_gap(&self) -> Option<i32> {
        let index = self.gap_index()?;
        Some(self.course.platforms()[index].right + 1 - self.player_x)
    }

    fn gap_index(&self) -> Option<usize> {
        self.course
            .platforms()
            .windows(2)
            .position(|pair| pair[0].contains(self.player_x))
    }

    fn platform_at(&self, x: i32) -> Option<&Platform> {
        self.course
            .platforms()
            .iter()
            .find(|platform| platform.contains(x))
    }

    fn is_grounded(&self) -> bool {
        self.vertical_velocity == 0
            && self
                .platform_at(self.player_x)
                .is_some_and(|p| p.y == self.player_y)
    }

    /// Advances the simulation by one tick, unless the run has already ended.
    pub fn step(&mut self, action: Action) {
        if self.status != RunStatus::Playing {
            return;
        }

        self.ticks += 1;
        let previous_y = self.player_y;
        let grounded = self.is_grounded();

        match action.horizontal {
            Horizontal::Idle => {}
            Horizontal::MoveRight => self.player_x += 1,
            Horizontal::MoveLeft => self.player_x -= 1,
        }

        if action.jump_pressed && grounded {
            self.vertical_velocity = JUMP_VELOCITY;
        }

        (self.player_y, self.vertical_velocity) =
            advance_vertical(self.player_y, self.vertical_velocity);

        if let Some(platform) = self.platform_at(self.player_x)
            && self.vertical_velocity < 0
            && previous_y >= platform.y
            && self.player_y <= platform.y
        {
            self.player_y = platform.y;
            self.vertical_velocity = 0;
            if self.player_x >= self.course.finish_x() {
                self.status = RunStatus::Won;
            }
        }
        if self.status == RunStatus::Playing
            && (self.player_y <= FALL_LIMIT || self.ticks >= MAX_TICKS)
        {
            self.status = RunStatus::Lost;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Action, Game, Horizontal, RunStatus, jump_reach};

    fn move_horizontally(horizontal: Horizontal) -> Action {
        Action {
            horizontal,
            ..Action::default()
        }
    }

    fn press_jump() -> Action {
        Action {
            jump_pressed: true,
            ..Action::default()
        }
    }

    #[test]
    fn move_right_advances_one_unit_per_tick() {
        let mut game = Game::default();
        assert_eq!(game.player_x(), 0);

        game.step(move_horizontally(Horizontal::MoveRight));
        assert_eq!(game.player_x(), 1);

        game.step(move_horizontally(Horizontal::MoveRight));
        assert_eq!(game.player_x(), 2);
    }

    #[test]
    fn idle_keeps_the_current_position() {
        let mut game = Game::default();
        game.step(move_horizontally(Horizontal::MoveRight));

        game.step(Action::default());

        assert_eq!(game.player_x(), 1);
        assert_eq!(game.player_y(), 0);
    }

    #[test]
    fn move_left_advances_one_unit_per_tick() {
        let mut game = Game::default();
        assert_eq!(game.player_x(), 0);

        game.step(move_horizontally(Horizontal::MoveLeft));
        assert_eq!(game.player_x(), -1);

        game.step(move_horizontally(Horizontal::MoveLeft));
        assert_eq!(game.player_x(), -2);
    }

    #[test]
    fn jump_lifts_off_and_gravity_brings_player_back_to_ground() {
        let mut game = Game::default();

        game.step(press_jump());
        assert_eq!(game.player_y(), 3);

        for expected_height in [5, 6, 6, 5, 3, 0] {
            game.step(Action::default());
            assert_eq!(game.player_y(), expected_height);
        }
        assert_eq!(game.vertical_velocity, 0);

        game.step(press_jump());
        assert_eq!(game.player_y(), 3);
    }

    #[test]
    fn pressing_jump_in_midair_does_not_restart_the_jump() {
        let mut game = Game::default();
        game.step(press_jump());

        game.step(press_jump());

        assert_eq!(game.player_y(), 5);
    }

    #[test]
    fn player_can_jump_and_move_right_in_the_same_tick() {
        let mut game = Game::default();

        game.step(Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: true,
        });

        assert_eq!(game.player_x(), 1);
        assert_eq!(game.player_y(), 3);
    }

    #[test]
    fn walking_off_the_edge_makes_the_player_fall() {
        let mut game = Game::default();
        for _ in 0..4 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        assert_eq!((game.player_x(), game.player_y()), (4, 0));
        assert_eq!(game.distance_to_gap(), Some(1));
        assert!(game.is_grounded());

        game.step(move_horizontally(Horizontal::MoveRight));

        assert_eq!((game.player_x(), game.player_y()), (5, -1));
        assert_eq!(game.distance_to_gap(), None);
        assert!(!game.is_grounded());
    }

    #[test]
    fn jumping_from_the_edge_lands_on_the_far_platform() {
        let mut game = Game::default();
        for _ in 0..4 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }

        game.step(Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: true,
        });
        assert_eq!((game.player_x(), game.player_y()), (5, 3));

        for _ in 0..6 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        assert_eq!((game.player_x(), game.player_y()), (11, 0));
        assert_eq!(game.player_x() - 4, jump_reach(0));
        game.step(Action::default());
        assert_eq!(game.player_y(), 0);
    }

    #[test]
    fn moving_under_a_platform_does_not_snap_the_player_up() {
        let mut game = Game::default();
        for _ in 0..7 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        assert_eq!((game.player_x(), game.player_y()), (7, -6));

        game.step(move_horizontally(Horizontal::MoveRight));

        assert_eq!((game.player_x(), game.player_y()), (8, -10));
    }

    #[test]
    fn landing_and_reaching_the_finish_wins_and_freezes_the_run() {
        let mut game = Game::default();
        for _ in 0..4 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        game.step(Action {
            horizontal: Horizontal::MoveRight,
            jump_pressed: true,
        });
        for _ in 0..8 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        assert_eq!(game.status(), RunStatus::Playing);

        game.step(move_horizontally(Horizontal::MoveRight));
        assert_eq!(game.status(), RunStatus::Won);
        game.step(move_horizontally(Horizontal::MoveRight));
        assert_eq!(game.player_x(), 14);
    }

    #[test]
    fn falling_ends_the_run_until_reset() {
        let mut game = Game::default();
        for _ in 0..9 {
            game.step(move_horizontally(Horizontal::MoveRight));
        }
        assert_eq!(game.status(), RunStatus::Lost);
        let fallen_y = game.player_y();
        game.step(press_jump());
        assert_eq!(game.player_y(), fallen_y);

        game.reset();
        assert_eq!(game.status(), RunStatus::Playing);
        assert_eq!((game.player_x(), game.player_y()), (0, 0));
        game.step(press_jump());
        assert_eq!(game.player_y(), 3);
    }
}
