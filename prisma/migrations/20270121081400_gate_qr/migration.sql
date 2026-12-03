-- CreateEnum
CREATE TYPE "GateQrMode" AS ENUM ('OFF', 'POSTER', 'SCREEN');

-- AlterEnum
ALTER TYPE "AccessMethod" ADD VALUE 'GATE';

-- AlterTable
ALTER TABLE "tenants" ADD COLUMN     "gate_qr_mode" "GateQrMode" NOT NULL DEFAULT 'OFF',
ADD COLUMN     "gate_qr_version" INTEGER NOT NULL DEFAULT 1;

