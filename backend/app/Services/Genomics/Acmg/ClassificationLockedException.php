<?php

namespace App\Services\Genomics\Acmg;

use DomainException;

class ClassificationLockedException extends DomainException
{
    public function __construct()
    {
        parent::__construct('This classification is signed off and can no longer change. Start a new classification instead.');
    }
}
