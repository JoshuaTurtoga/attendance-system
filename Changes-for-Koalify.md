**General Stuff:**

Add sorting, filtering, and searching options for attendance, grades list, and all other relevant lists.
For rapid roll call and rapid grading workflows, make the screen automatically center the currently active "card" so that moving through the students doesn't require contestant scrolling up/down.
For rapid roll call and rapid grading workflows, add a fraction showing the current student's number out of the total students. Optionally, add a progress bar that shows how much of the students have been graded/marked for attendance.
For rapid roll call and rapid grading workflows, add a search function for names. Add a search field somewhere for searching. Additionally, we can also have a feature where typing while a text field is not in focus automatically begins a search query with whatever you are typing. For both methods, searching will highlight student "cards" matching your search query and cause you to jump to the first matching card, and you can "jump" to other matching cards via a button.
Always ask for confirmation before saving any changes made to attendances and grades

**Additions:**

Add new tab in instructor's view of classroom: Koalify Accounts

This shows the Koalify accounts that joined the class. This is separate from the class roster/class list tab

Here, instructors can interact and manage koalify accounts. This includes accepting requests to join the class, and the ability to "link" a koalify account with a student in that class's class roster/list. By doing so, that Koalify account gains access to privileges related to that student (e.g., viewing their grades, attendance, etc.)

Optionally, the instructor should also have the option to do this "linking" in the Class Roster tab

Add new feature: "Dropping" students
This status can be added by the instructor via tha class roster page.
If a student is dropped, they will still be in the class list, but they will technically still be in the class list for that class, but they will no longer show up in the rapid roll call and rapid grading workflows. In lists, they will be shaded red, and you cannot add to their grades nor attendance.
The instructor should provide a reason for dropping when dropping a student.
The koalify account linked to a dropped student should be notified that they are dropped and the reason provided by the instructor.

Add a feature that marks students in the class list eligible for dropping. This student becomes highlighted in the class list with a notification showing why they are viable to be dropped (e.g., consecutive absences). By clicking, the instructor gets to choose whether to fully drop that student, or to notify that student with a warning. The student will receive this warning in their notifications.

(This is a new suggestion by me) Add a feature where the instructor can select a student in their class roster and view their grades and attendance specifically, in which they can also edit if they want to

For the rapid fire grading workflow, add another option: Search and Grade (Rename the current mode to Alphabetical Order option to differentiate). This is for when you are recording grades from a pile of papers that aren't sorted alphabetically.
In this option, instead of having student cards presorted alphabetically where you have to click each card to input a grade, this flow is followed:

1. Ask for a student's name. This provides a text field which functions also as a search field. Typing here shows a drop down list of students that match. From this list, you get to select a student to grade. By default, the first result is highlighted (so entering selects that student first). Pressing up or down allows you to navigate the list, and entering selects. If only one student is in the results, entering selects that student.
2. Input Grade for the selected student

3. Enter to save that grade for that student

4. Loop back to 1 to grade more students. The drop down list should still show already graded students, but put them at the end of the list and have them marked as "Already Graded". If selected, already graded students can still be graded again, just ask the user to confirm whether to overwrite the previous grade before saving and going to grade another student.
5. Press a button to end grading.

For rapid fire grading and attendance, before exiting the workflows and saving, ask for confirmation. If there are still students who do not have grades, show them in this confirmation screen (e.g., x and y still do not have grades. Are you sure you want to exit?). Show options for going back to continue recording, save and exit, and exit without saving.

**Attendance:**

Add a "Generate Dates" button in the attendance list if there are no attendance dates

For the attendance page (and probably also the grades page), the table cells shouldn't be editable on tap by default. Instead, there should be a button to enable editing mode so as to avoid misclicks. Then, before exiting editing mode or losing focus or moving to another tab, first ask to confirm before saving (or to discard changes). Optionally, show a list of changes made in this screen.

For attendance rapid roll call, add a clear indication of the current date the attendance is for.

Before rapid roll call starts, prompt an input from the user asking "For what date?". Default option should be "Today", but not when there is no class today.

Add a button for a selected day to "Mark All Blank Cells as Absent"

**Grades:**

Rename "Categorized Grades" to "Grades"

Rename "Maximum Score (Points)" to "Total Possible Score (TPS)"

Polish the Rapid Grade Recording feature since the UI with the cards is currently messy. Fix button redundancies. Fix the logic for when the user clicks off of the input field for grades and goes to another part of the UI.

In rapid grading, add a "Mark as Absent" button which also updates the attendance of that student.
If attendance is already recorded for a certain day, when performing a rapid grading workflow for an activity on that date, have an indicator of "Marked as Absent in Attendance". You should still be able to give them a grade, though.

**Student POV:**
Polish the UI for viewing your grades and attendance for classes
Add a feature that allows the student to upload:

1. UB ID picture (which can be viewed by the instructor via your student Koalify account in the Koalify Accounts tab, and your student listing in the Class Roster tab IF your account is linked to that student)
2. Profile Picture (shows up in your Koalify Account ig)

**Bugs:**
Bug: When inputting grades via rapid fire mode, even if you already inputted a value in the text field for the current student, it does not automatically save that score for that student, and yet their card is marked as if they were already graded. When saving this rapid fire grading session, they end up having a blank grade.
Fix: Automatically "save" the student's score in the text field when the text field or current student card loses focus (e.g., when going to another student card), so that their grades will be saved and recorded upon exiting the workflow.
