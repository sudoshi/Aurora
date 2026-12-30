# Data handling for review

The acceptance environment admits only synthetic data. The app cannot verify that every uploaded file, free-text field or pasted message is fictional. Do not use patient records, personal contact details, real scanner files or a real account password. Stop the session and contact the operator privately if a real record appears.

| Data class | Where it can reside | Who can use it or where it can leave |
|---|---|---|
| Accounts, roles, preferences and audit events | PostgreSQL application schema. Browser sign-in and cached UI state on the device. | Assigned user and permitted administrators. Audit metadata can include IDs, IP and user agent. |
| Clinical, imaging and genomic records | Local clinical schema and linked metadata | Shared authenticated clinical workspace under D1. Exports may contain identifiers. |
| Cases, sessions, votes, follow-ups and tasks | Application records with patient and account references | Case team and administrators for case-specific information. Meeting listings and patient-level tasks have broader visibility. |
| Notes, discussions, chat and attachments | PostgreSQL and file storage. New Commons attachments use private storage. | Authorized readers can download a copy. Channel and thread messages can travel over the site's own Reverb connection. |
| Avatars | Public file volume with a constrained avatar route | The image can be retrieved by URL. Never upload a patient or personal image. |
| Uploaded variant files and parse summaries | Application storage, upload metadata and staged records | Use only generated files. Keep reports and archives private. Avoid identifiable sample labels and filenames. |
| Assistant history and draft evidence | Laravel conversation records, encrypted temporary draft snapshots in cache, decisions in PostgreSQL | Conversation owner or authorized case team, depending on the record. Provider calls are disabled for this beta. |
| Operations data | Redis, database failure records, container logs, test artifacts and operator backup directory | Operations staff. Logs and traces may contain identifiers even without a full record. Protect them as sensitive. |

## External connections

- **Google Gemini, only when the operator sets a key.** The hosted synthetic beta sends questions, page context and synthetic records to Google. The free tier lets Google use that content to improve its products. The signed-in person's name is replaced before sending. The AI service refuses a key unless the profile is marked synthetic. Do not connect real data on these terms.
- **Disabled in the synthetic profile.** Public enrollment, external email and SMS, the shared PACS except for listed public [example scans](../deployment/hosted-beta.md#example-scans), external evidence refresh other than ClinVar, peer discovery and federation export. Synthetic files still travel from the browser to the local application.
- **Connected configurations.** An identity provider or mail service may receive account information. A PACS can receive study identifiers. Literature and reference services can receive query terms or variant information. A model service can see the submitted question and selected context. Redaction and filtering require separate testing for every provider and data class.
- **Exports.** FHIR resources and Phenopackets can contain identifiers. A download transfers control to the recipient. A Beacon answer applies a group threshold. MME transfers a case profile. A federation query can contain an encoded fingerprint and coded filters. An aggregate response does not erase the disclosure inherent in the query.
- **Consent.** The [discovery event log](../interop/discovery-consent.md) applies only to Beacon and MME. It does not authorize model calls, ordinary exports or federation snapshots. Withdrawal affects future participation and cannot recall a copy already received elsewhere.

See [retention](../deployment/data-retention.md) for operational handling. Approval of actual processing, deletion schedules and cross-site transfers belongs to the receiving institution.
