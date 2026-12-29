#include "Game/OrionDisc.h"
#include "Components/SphereComponent.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/ProjectileMovementComponent.h"
#include "NiagaraComponent.h"
#include "Net/UnrealNetwork.h"
#include "Core/OrionGameMode.h"

AOrionDisc::AOrionDisc()
{
	PrimaryActorTick.bCanEverTick = true;
	bReplicates = true;
	SetReplicateMovement(true);
	Tags.Add(TEXT("Disc"));

	CollisionSphere = CreateDefaultSubobject<USphereComponent>(TEXT("CollisionSphere"));
	CollisionSphere->SetSphereRadius(10.0f);
	CollisionSphere->SetCollisionProfileName(TEXT("Projectile"));
	CollisionSphere->SetSimulatePhysics(false);
	RootComponent = CollisionSphere;

	DiscMesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("DiscMesh"));
	DiscMesh->SetupAttachment(CollisionSphere);
	DiscMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	ProjectileMovement = CreateDefaultSubobject<UProjectileMovementComponent>(TEXT("ProjectileMovement"));
	ProjectileMovement->SetUpdatedComponent(CollisionSphere);
	ProjectileMovement->InitialSpeed = 0.0f;
	ProjectileMovement->MaxSpeed = MaxDiscSpeed;
	ProjectileMovement->bRotationFollowsVelocity = true;
	ProjectileMovement->bShouldBounce = true;
	ProjectileMovement->Bounciness = DiscBounceMultiplier;
	ProjectileMovement->ProjectileGravityScale = DiscGravityScale;

	TrailEffect = CreateDefaultSubobject<UNiagaraComponent>(TEXT("TrailEffect"));
	TrailEffect->SetupAttachment(CollisionSphere);
	TrailEffect->SetAutoActivate(false);

	bIsHeld = false;
	LastThrowerTeam = -1;
	HoldingPlayer = nullptr;
	TimeSinceThrow = 0.0f;
}

void AOrionDisc::BeginPlay()
{
	Super::BeginPlay();

	CollisionSphere->OnComponentHit.AddDynamic(this, &AOrionDisc::OnDiscHit);
	CollisionSphere->OnComponentBeginOverlap.AddDynamic(this, &AOrionDisc::OnDiscOverlap);
}

void AOrionDisc::Tick(float DeltaTime)
{
	Super::Tick(DeltaTime);

	if (!bIsHeld)
	{
		TimeSinceThrow += DeltaTime;
		// Apply slight curve based on spin
		if (ProjectileMovement->Velocity.Size() > 100.0f)
		{
			FVector CurveForce = FVector::CrossProduct(ProjectileMovement->Velocity.GetSafeNormal(), FVector::UpVector) * CurveStrength * DeltaTime;
			ProjectileMovement->Velocity += CurveForce;
		}
	}
}

void AOrionDisc::GetLifetimeReplicatedProps(TArray<FLifetimeProperty>& OutLifetimeProps) const
{
	Super::GetLifetimeReplicatedProps(OutLifetimeProps);
	DOREPLIFETIME(AOrionDisc, bIsHeld);
	DOREPLIFETIME(AOrionDisc, LastThrowerTeam);
	DOREPLIFETIME(AOrionDisc, HoldingPlayer);
	DOREPLIFETIME(AOrionDisc, DiscVelocity);
}

void AOrionDisc::ServerLaunch_Implementation(FVector Direction, float Power, int32 TeamIdx)
{
	bIsHeld = false;
	HoldingPlayer = nullptr;
	LastThrowerTeam = TeamIdx;
	TimeSinceThrow = 0.0f;

	DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
	CollisionSphere->SetSimulatePhysics(false);
	ProjectileMovement->SetActive(true);
	ProjectileMovement->Velocity = Direction * Power;
	DiscVelocity = ProjectileMovement->Velocity;

	TrailEffect->Activate(true);
}

void AOrionDisc::ServerAttachToPlayer_Implementation(AActor* Player)
{
	if (!Player) return;
	bIsHeld = true;
	HoldingPlayer = Player;

	ProjectileMovement->SetActive(false);
	ProjectileMovement->Velocity = FVector::ZeroVector;
	TrailEffect->Deactivate();

	AttachToActor(Player, FAttachmentTransformRules::SnapToTargetNotIncludingScale);
	MulticastOnCaught(Player);
}

void AOrionDisc::ServerDetach_Implementation()
{
	bIsHeld = false;
	HoldingPlayer = nullptr;
	DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
}

void AOrionDisc::ResetToCenter(FVector CenterPos)
{
	DetachFromActor(FDetachmentTransformRules::KeepWorldTransform);
	SetActorLocation(CenterPos);
	bIsHeld = false;
	HoldingPlayer = nullptr;
	LastThrowerTeam = -1;
	ProjectileMovement->SetActive(false);
	ProjectileMovement->Velocity = FVector::ZeroVector;
	TrailEffect->Deactivate();
}

void AOrionDisc::OnDiscHit(UPrimitiveComponent* HitComp, AActor* OtherActor,
	UPrimitiveComponent* OtherComp, FVector NormalImpulse, const FHitResult& Hit)
{
	if (bIsHeld) return;
	MulticastOnBounce(Hit.ImpactPoint, Hit.ImpactNormal);
	CheckGoalZone(GetActorLocation());
}

void AOrionDisc::OnDiscOverlap(UPrimitiveComponent* OverlappedComp, AActor* OtherActor,
	UPrimitiveComponent* OtherComp, int32 OtherBodyIndex,
	bool bFromSweep, const FHitResult& SweepResult)
{
	if (bIsHeld || TimeSinceThrow < 0.2f) return;

	if (OtherActor && OtherActor->ActorHasTag(TEXT("GoalZone")))
	{
		CheckGoalZone(GetActorLocation());
	}
}

void AOrionDisc::CheckGoalZone(const FVector& Location)
{
	TArray<AActor*> Overlapping;
	CollisionSphere->GetOverlappingActors(Overlapping);

	for (AActor* Actor : Overlapping)
	{
		if (Actor->ActorHasTag(TEXT("GoalA")) && LastThrowerTeam == 1)
		{
			if (AOrionGameMode* GM = Cast<AOrionGameMode>(GetWorld()->GetAuthGameMode()))
				GM->ServerScoreGoal(1);
		}
		else if (Actor->ActorHasTag(TEXT("GoalB")) && LastThrowerTeam == 0)
		{
			if (AOrionGameMode* GM = Cast<AOrionGameMode>(GetWorld()->GetAuthGameMode()))
				GM->ServerScoreGoal(0);
		}
	}
}

void AOrionDisc::MulticastOnBounce_Implementation(FVector HitLocation, FVector HitNormal)
{
	// Spawn bounce VFX + sound. Override in Blueprint.
}

void AOrionDisc::MulticastOnCaught_Implementation(AActor* Catcher)
{
	// Play catch VFX. Override in Blueprint.
}
