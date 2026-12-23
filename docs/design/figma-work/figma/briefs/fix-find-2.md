# Find courses: second round, after the independent review (23 Dec 2026)

Work only on the page "Find courses" (id 99:5578). What was asked for it before: `find.md`, `fix-find.md`. All facts below were checked in the code.

1. **Rows** (Course row, in the search windows and while typing): the season stands in front of the day ("Spring · Tue 13–17 · BSc", phone "Spring · Tue 13–17").
   On the phone the title has its own line now, so rows are 22 px taller: run `settle()` first, then check every phone search screen (nothing cut, sheet at the bottom edge).
2. **Suggested searches must work today** (`backend/dtuca/domain/intent.py`): a bare "light" is not read as workload. Replace "light courses in spring" with
   "light workload in spring" and "no written exam, Tuesday morning" with "machine learning, no Fridays". Home 99:5581 and all copies behind other screens,
   search window 111:38777, phone 111:70011, phone home if it has them. The result counts beside them must stay true (`search_courses` of the MCP server) or go.
3. **Addresses in notes** (`web/lib/search-params.ts`): `workload_max=3.1`, not `workload=light`; departments repeat the key, `dept=01&dept=02`. Notes of 111:63499, 111:75806,
   111:60242, 140:49193. Add: "The words 'light workload' set 3.0 today (`intent.py`). Use the same limit as the cards, 3.1."
4. A long list, the end 111:66207: no words and no filter, so PhD is on. Counts for all 1,761 courses: BSc 376, MSc 800, BEng 413, PhD 172.
5. Filter menu, workload 111:41764: "Show 341 courses". Note: "The filter compares the rounded number that the card shows (one decimal)."
6. More like a course 111:66991, phone 140:49697, and Similar courses on the course page show the same courses in the same order. Take one real answer for 02451 from
   `recommend_courses` or `search_courses` (say in the note which call), use its first ten here. Tell in your answer which four come first: the Course page follows you.
7. Notes of 111:43799, 111:73093, 111:74298: "Compare ships if there is time. Without it this row and the link in the header are left out."
8. Phone 111:75806: button "Without Spring and Light workload: 10 courses" (two lines are fine). Phone 111:75929: heading "Or start with a course many students take".
9. One action, one name: "Clear filters" for all filters (99:7498, 111:71128 and its copies), "Clear" only inside one filter menu.
