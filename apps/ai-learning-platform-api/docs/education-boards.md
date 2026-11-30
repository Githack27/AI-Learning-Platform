# Indian education board catalog

Reviewed on **28 November 2026**. `src/db/indian-boards.js` is the maintained
catalog of 70 choices. Each row has a stable code, full name, abbreviation, and
source URL. `drizzle/0002_indian_education_boards.sql` is the corresponding INSERT
data migration for existing installations. `db:seed`, `db:setup`, routine startup,
and the backward-compatible `db:sync-boards` command all reconcile this local
catalog. Registration makes no external board requests.

## Sources and coverage

The baseline is the Ministry of Education's 65-entry **List of School Education
Boards in India**, hosted by [PSSCIVE, NCERT](https://www.psscive.ac.in/storage/uploads/documents/1709611840_List%20of%20School%20Education%20Boards%20in%20India%20%28317.81%20KB%29.pdf).
An additional [Ministry-hosted copy](https://www.dsel-education.gov.in/static/uploads/2025/12/e07a33b433b727c5925f0f106acabc17.pdf)
was cross-checked. The baseline is an older publication, not a freshly published
2026 register; the review incorporates the following primary-source updates:

- [Assam State School Education Board](https://asseb.in/) replaced SEBA and AHSEC
  in September 2024. Divisions I and II remain separate choices for secondary and
  higher-secondary students, with their former names searchable. ASOS is its
  open-school division rather than an independent awarding board.
- [Karnataka School Examination and Assessment Board](https://kseab.karnataka.gov.in/en)
  replaces the former KSEEB entry and covers SSLC / PUC.
- [Telangana's official directory](https://www.telangana.gov.in/state-web-directory/)
  supplies the Board of Intermediate Education, omitted from the baseline list.
- [Haryana Open School](https://bseh.org.in/haryana-open-school) and
  [Himachal Pradesh State Open School](https://hpbose.org/master/sos/sos_prospectus.pdf)
  are included as explicitly labelled divisions of their parent boards.
- [Madhya Pradesh Madarsa Board](https://mpmb.org.in/), also listed in the
  [MP government services directory](https://services.mp.gov.in/eservice/eServices?srvs=21),
  supplements the specialist Sanskrit and madrasa boards in the baseline.
- The former Uttarakhand Madarsa Shiksha Parishad is omitted from current choices:
  section 21 of the [Uttarakhand Minority Education Act, 2025, official gazette](https://cdnbbsr.s3waas.gov.in/s3bc7f621451b4f5df308a8e098112185d/uploads/2025/11/20251117209462515.pdf)
  repeals its governing legislation from 1 July 2026, with savings for the 2025–26
  examinations. Current students use their awarding school board, such as UBSE.
- [Cambridge International in India](https://www.cambridgeinternational.org/cambridge-international-in-india/)
  and [International Baccalaureate in India](https://ibo.org/country/in) cover these
  common international curricula taught in Indian schools. They are not described
  as Indian statutory boards.

The list covers national, state/UT, open-school, primary, vocational, Sanskrit and
madrasa boards in the reviewed sources, including Goa's technical board. It does
not create fictitious state boards for regions that use CBSE, CISCE or another
existing board. State/country filtering is not introduced. Universities and foreign
boards without this India-focused scope are not automatically imported. This is a
reviewed application catalog, not a claim of universal certificate equivalence or
an exhaustive legal register of every awarding institution.

## Updating the catalog safely

Verify additions/renames against a government publication, statute or the board's
own official site; record the source and review date. Preserve existing stable
codes when renaming. Add a new SQL data migration when publishing a catalog change,
and update the coverage tests. Never edit an already applied migration.

Both migration and seeder update existing canonical rows in place. Rows absent
from the approved catalog (including polluted imports and duplicate legacy rows)
become `is_active = false`; they are never deleted. Existing learner profile
foreign keys and historical names remain valid. New registrations can select only
active choices. Repeated seeds insert only missing codes, avoiding unnecessary
SMALLSERIAL sequence consumption. The legacy `wikidata_id` column remains only for
historical records; no importer writes to it. `synced_at` now records the catalog
review date. The API's one-minute lookup cache refreshes naturally, or immediately
when the API is restarted after migration.
