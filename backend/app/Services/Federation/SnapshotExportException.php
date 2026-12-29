<?php

namespace App\Services\Federation;

use RuntimeException;

/** Messages are shown to the operator, so they must never contain patient data. */
class SnapshotExportException extends RuntimeException {}
