class HolidayMotion {
	paused = $state(false);

	toggle(): void {
		this.paused = !this.paused;
	}
}

export const holidayMotion = new HolidayMotion();
