# Decision drafts and review evidence

**Research use only.** In the isolated beta the team records decisions manually. An unavailable assistant returns an explicit degraded state. Drafting with an external model, including direct proxy requests, is disabled.

## Connected workflow

1. An authorized reviewer requests a draft for a case. Laravel resolves the patient and clinical question from the case and calls the [internal AI service](service-access.md).
2. The draft must have a model identifier, supported type, bounded text and confidence, and an explicit source list. Laravel stores an encrypted snapshot in cache for 30 minutes. The opaque draft ID is bound to the reviewer, case and patient.
3. The reviewer examines the evidence, selects the sources to keep and confirms review. Reviewer confidence is optional. Source indices refer to the original list. The reviewer can edit the recommendation, rationale and decision type.
4. Recording a reviewed decision consumes the snapshot. Concurrent, mismatched, expired or already used drafts must be reloaded or regenerated. Saved attribution comes from the staged draft. Older clients can still report AI attribution outside synthetic mode. Only staged reviews produce measured review metadata.

`ai_review_metrics` captures elapsed time, changes in recommendation and rationale, a type-change flag, counts of sources kept and rejected, optional reviewer confidence and its difference from model confidence. Edit distances use UTF-8 bytes. Either text over 8,192 bytes makes the corresponding distance unavailable. Review time includes interruptions. These measures describe editing behavior and do not establish accuracy or outcome quality.

## Conversation memory and configuration

Laravel persists conversations per user in the database. Each request can include up to ten recent eligible messages from the same conversation. `ABBY_CONTEXT_DAYS` defaults to 30. This window limits context sent to the service. Record deletion is governed separately by the [retention policy](../deployment/data-retention.md).

Set `CLAUDE_MODEL` and `OLLAMA_MODEL` in the private AI environment. Check that the configured local tag exactly matches an installed model. Record the local model digest and provider version with the deployment. Model availability, behavioral validation and institutional approval are separate checks. The beta has no external model account and does not validate clinical recommendations.
