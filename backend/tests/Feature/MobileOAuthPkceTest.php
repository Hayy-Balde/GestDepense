<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use App\Services\OAuthHandoffService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Connexion Google depuis l'application Android.
 *
 * Le code de passerelle revient par le lien profond `fintrack://`, qu'une
 * autre application pourrait déclarer. Il est donc lié à un défi PKCE : sans
 * le vérificateur d'origine, il ne doit pas pouvoir être échangé.
 */
class MobileOAuthPkceTest extends TestCase
{
    use RefreshDatabase;

    private const VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

    private function issueMobileCode(User $user): string
    {
        $challenge = OAuthHandoffService::challengeFor(self::VERIFIER);

        return app(OAuthHandoffService::class)->issue($user, $challenge);
    }

    public function test_challenge_matches_rfc7636_example(): void
    {
        $this->assertSame(
            'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
            OAuthHandoffService::challengeFor(self::VERIFIER),
        );
    }

    public function test_mobile_code_is_exchanged_with_the_right_verifier(): void
    {
        $code = $this->issueMobileCode(User::factory()->create());

        $this->postJson('/api/auth/oauth/exchange', [
            'code' => $code,
            'code_verifier' => self::VERIFIER,
        ])->assertOk()->assertJsonStructure(['access_token', 'user']);
    }

    public function test_intercepted_mobile_code_without_verifier_is_rejected(): void
    {
        $code = $this->issueMobileCode(User::factory()->create());

        $this->postJson('/api/auth/oauth/exchange', ['code' => $code])->assertStatus(401);
    }

    public function test_mobile_code_with_wrong_verifier_is_rejected_and_consumed(): void
    {
        $code = $this->issueMobileCode(User::factory()->create());

        $this->postJson('/api/auth/oauth/exchange', [
            'code' => $code,
            'code_verifier' => str_repeat('a', 43),
        ])->assertStatus(401);

        // Une tentative ratée consomme le code : il ne peut plus servir.
        $this->postJson('/api/auth/oauth/exchange', [
            'code' => $code,
            'code_verifier' => self::VERIFIER,
        ])->assertStatus(401);
    }

    public function test_web_code_still_works_without_verifier(): void
    {
        $code = app(OAuthHandoffService::class)->issue(User::factory()->create());

        $this->postJson('/api/auth/oauth/exchange', ['code' => $code])->assertOk();
    }

    public function test_android_redirect_requires_a_valid_challenge(): void
    {
        $this->get('/api/auth/google/redirect?platform=android&code_challenge=trop-court')
            ->assertStatus(422);
    }
}
