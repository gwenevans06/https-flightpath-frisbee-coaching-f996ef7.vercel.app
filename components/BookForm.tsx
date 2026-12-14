"use client";

// Same behavior as the original site: opens the visitor's email app with the request filled in.
const COACH_EMAIL = "coach@example.com";

export default function BookForm() {
  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body =
      "Name: " + f.get("name") + "\nThrow: " + f.get("throw") + "\nExperience: " + f.get("level") + "\n\n" + f.get("notes");
    location.href =
      "mailto:" + COACH_EMAIL + "?subject=" + encodeURIComponent("FlightPath session request") + "&body=" + encodeURIComponent(body);
  }

  return (
    <form className="book" id="bookForm" onSubmit={onSubmit}>
      <label>
        Your name
        <input name="name" required autoComplete="name" />
      </label>
      <label>
        Throw to work on
        <select name="throw">
          <option>Backhand</option>
          <option>Forehand</option>
          <option>Hammer</option>
          <option>Not sure yet</option>
        </select>
      </label>
      <label>
        Experience
        <select name="level">
          <option>Just starting out</option>
          <option>Play casually</option>
          <option>Play competitively</option>
        </select>
      </label>
      <label>
        What isn&rsquo;t working?
        <textarea name="notes" rows={4} placeholder="For example: my backhand floats up and to the right." />
      </label>
      <button className="btn" type="submit">
        Send request
      </button>
    </form>
  );
}
