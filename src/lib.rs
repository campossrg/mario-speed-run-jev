//! The platformer's simulation, independent of the browser and controllers.

const GRAVITY_PER_TICK: i32 = 1;
const JUMP_VELOCITY: i32 = 4;
const PLATFORM_Y: i32 = 0;

struct Platform {
    left: i32,
    right: i32,
}

const PLATFORMS: [Platform; 2] = [
    Platform { left: -4, right: 4 },
    Platform { left: 8, right: 16 },
];

fn has_platform_at(x: i32) -> bool {
    PLATFORMS
        .iter()
        .any(|platform| (platform.left..=platform.right).contains(&x))
}

/// The horizontal input for one tick.
#[derive(Default)]
pub enum Horizontal {
    #[default]
    Idle,
    MoveRight,
    MoveLeft,
}

/// The inputs to apply together during a single simulation tick.
#[derive(Default)]
pub struct Action {
    pub horizontal: Horizontal,
    /// A new jump press, not a held key. Presses in midair are ignored.
    pub jump_pressed: bool,
}

/// The current simulation state.
#[derive(Default)]
pub struct Game {
    player_x: i32,
    player_y: i32,
    vertical_velocity: i32,
}

impl Game {
    /// Returns the player's horizontal position in world units.
    pub fn player_x(&self) -> i32 {
        self.player_x
    }

    /// Returns the player's vertical position relative to the platform surface.
    pub fn player_y(&self) -> i32 {
        self.player_y
    }

    /// Advances the simulation by one tick.
    pub fn step(&mut self, action: Action) {
        let previous_y = self.player_y;
        let grounded = previous_y == PLATFORM_Y
            && self.vertical_velocity == 0
            && has_platform_at(self.player_x);

        match action.horizontal {
            Horizontal::Idle => {}
            Horizontal::MoveRight => self.player_x += 1,
            Horizontal::MoveLeft => self.player_x -= 1,
        }

        if action.jump_pressed && grounded {
            self.vertical_velocity = JUMP_VELOCITY;
        }

        self.vertical_velocity -= GRAVITY_PER_TICK;
        self.player_y += self.vertical_velocity;

        if self.vertical_velocity < 0
            && previous_y >= PLATFORM_Y
            && self.player_y <= PLATFORM_Y
            && has_platform_at(self.player_x)
        {
            self.player_y = PLATFORM_Y;
            self.vertical_velocity = 0;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Action, Game, Horizontal};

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

        game.step(move_horizontally(Horizontal::MoveRight));

        assert_eq!((game.player_x(), game.player_y()), (5, -1));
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
}
