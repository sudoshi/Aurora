<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class StoreEventRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'title' => 'required|string|max:255',
            'description' => 'nullable|string|max:5000',
            'time' => 'required|date',
            'duration' => 'required|integer|min:1|max:1440',
            'location' => 'required|string|max:255',
            'category' => 'required|string|max:255',
            'team_members' => 'nullable|array',
            'team_members.*.user_id' => 'required|integer|distinct|exists:app.users,id',
            'team_members.*.role' => 'nullable|string|max:255',
            'patient_ids' => 'nullable|array',
            'patient_ids.*' => 'required|exists:dev.patients,id',
        ];
    }
}
