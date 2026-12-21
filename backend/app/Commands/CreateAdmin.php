<?php

namespace App\Commands;

use App\Models\AdminModel;
use App\Models\AuditLogModel;
use CodeIgniter\CLI\BaseCommand;
use CodeIgniter\CLI\CLI;
use RuntimeException;

class CreateAdmin extends BaseCommand
{
    protected $group = 'Security';
    protected $name = 'admin:create';
    protected $description = 'Create a back-office user using a hidden password prompt.';
    protected $usage = 'admin:create <email>';
    protected $arguments = ['email' => 'Email address for the admin account'];

    public function run(array $params)
    {
        $email = mb_strtolower(trim((string) ($params[0] ?? '')));
        if ($email === '' || mb_strlen($email) > 100 || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            CLI::error('Fournissez une adresse email valide.');

            return EXIT_ERROR;
        }

        $admins = new AdminModel();
        if ($admins->where('email', $email)->first() !== null) {
            CLI::error('Un compte existe déjà pour cette adresse.');

            return EXIT_ERROR;
        }

        try {
            $password = $this->readHidden('Mot de passe (12 caractères minimum) : ');
            $confirmation = $this->readHidden('Confirmer le mot de passe : ');
        } catch (RuntimeException $exception) {
            CLI::error($exception->getMessage());

            return EXIT_ERROR;
        }

        if (mb_strlen($password) < 12 || ! hash_equals($password, $confirmation)) {
            CLI::error('Mot de passe trop court ou confirmation incorrecte.');

            return EXIT_ERROR;
        }

        $admins->insert([
            'email' => $email,
            'password_hash' => password_hash($password, PASSWORD_DEFAULT),
        ]);
        (new AuditLogModel())->record($email, 'admin_created', 'CLI', '127.0.0.1');
        CLI::write("Compte back-office créé pour {$email}.", 'green');

        return EXIT_SUCCESS;
    }

    private function readHidden(string $prompt): string
    {
        $state = trim((string) shell_exec('stty -g 2>/dev/null'));
        if ($state === '') {
            throw new RuntimeException('Exécutez cette commande depuis un terminal interactif.');
        }

        exec('stty -echo');
        try {
            CLI::write($prompt, 'yellow');
            $value = fgets(STDIN);
        } finally {
            exec('stty ' . escapeshellarg($state));
            CLI::newLine();
        }

        return trim((string) $value);
    }
}
