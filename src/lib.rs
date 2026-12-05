//! The platformer's simulation, independent of the browser and controllers.

/// The input to apply during a single simulation tick.
pub enum Action {
    Idle,
    MoveRight,
    MoveLeft,
}

/// The current simulation state.
#[derive(Default)]
pub struct Game {
    player_x: i32,
}

impl Game {
    /// Returns the player's horizontal position in world units.
    pub fn player_x(&self) -> i32 {
        self.player_x
    }

    /// Advances the simulation by one tick.
    pub fn step(&mut self, action: Action) {
        match action {
            Action::Idle => {}
            Action::MoveRight => self.player_x += 1,
            Action::MoveLeft => self.player_x -= 1,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{Action, Game};

    #[test]
    fn move_right_advances_one_unit_per_tick() {
        let mut game = Game::default();
        assert_eq!(game.player_x(), 0);

        game.step(Action::MoveRight);
        assert_eq!(game.player_x(), 1);

        game.step(Action::MoveRight);
        assert_eq!(game.player_x(), 2);
    }

    #[test]
    fn idle_keeps_the_current_position() {
        let mut game = Game::default();
        game.step(Action::MoveRight);

        game.step(Action::Idle);

        assert_eq!(game.player_x(), 1);
    }

    #[test]
    fn move_left_advances_one_unit_per_tick() {
        let mut game = Game::default();
        assert_eq!(game.player_x(), 0);

        game.step(Action::MoveLeft);
        assert_eq!(game.player_x(), -1);

        game.step(Action::MoveLeft);
        assert_eq!(game.player_x(), -2);
    }
}
