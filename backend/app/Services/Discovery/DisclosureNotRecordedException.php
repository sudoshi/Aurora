<?php

namespace App\Services\Discovery;

use Symfony\Component\HttpKernel\Exception\HttpException;
use Throwable;

class DisclosureNotRecordedException extends HttpException
{
    public function __construct(?Throwable $previous = null)
    {
        parent::__construct(503, 'This disclosure could not be recorded, so nothing further was shared.', $previous);
    }
}
