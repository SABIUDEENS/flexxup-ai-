import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useCreateUserProfile } from "@workspace/api-client-react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getGetUserProfileQueryKey } from "@workspace/api-client-react";
import { ChevronRight, ChevronLeft } from "lucide-react";

const onboardingSchema = z.object({
  heightCm: z.coerce.number().min(100).max(250),
  weightKg: z.coerce.number().min(30).max(300),
  age: z.coerce.number().min(13).max(100),
  goal: z.enum(["fat_loss", "muscle_gain", "general"]),
  activityLevel: z.enum(["low", "medium", "high"]),
  sleepHours: z.coerce.number().min(1).max(14),
  hungerLevel: z.enum(["low", "medium", "high"]),
  experienceLevel: z.enum(["beginner", "intermediate"]),
});

type OnboardingValues = z.infer<typeof onboardingSchema>;

const STEPS = ["Stats", "Goals", "Lifestyle"];

export default function OnboardingPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const createProfile = useCreateUserProfile();
  const [step, setStep] = useState(0);

  const form = useForm<OnboardingValues>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      heightCm: 175,
      weightKg: 70,
      age: 25,
      goal: "general",
      activityLevel: "medium",
      sleepHours: 7,
      hungerLevel: "medium",
      experienceLevel: "beginner",
    },
  });

  const height = form.watch("heightCm");
  const weight = form.watch("weightKg");
  const bmi = height && weight ? (weight / ((height / 100) * (height / 100))).toFixed(1) : "--";

  const onSubmit = (values: OnboardingValues) => {
    createProfile.mutate({ data: values }, {
      onSuccess: (data) => {
        queryClient.setQueryData(getGetUserProfileQueryKey(), data);
        setLocation("/home");
      }
    });
  };

  const next = async () => {
    const fieldsPerStep: Array<Array<keyof OnboardingValues>> = [
      ["heightCm", "weightKg", "age"],
      ["goal", "experienceLevel"],
      ["activityLevel", "sleepHours", "hungerLevel"],
    ];
    const valid = await form.trigger(fieldsPerStep[step]);
    if (valid) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  return (
    <div className="min-h-screen bg-black flex flex-col items-center justify-center p-4">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4 }} className="w-full max-w-md">
        {/* Header */}
        <div className="mb-8 text-center">
          <h1 className="text-4xl font-black tracking-tight text-white mb-2">FLEXXUP AI</h1>
          <p className="text-muted-foreground uppercase tracking-widest text-sm">Precision Meets Grit</p>
        </div>

        {/* Step indicators */}
        <div className="flex items-center gap-2 mb-6">
          {STEPS.map((s, i) => (
            <div key={s} className="flex-1 flex flex-col items-center gap-1">
              <div className={`h-1.5 w-full rounded-full transition-colors ${i <= step ? "bg-primary" : "bg-white/10"}`} />
              <span className={`text-[10px] font-bold uppercase tracking-wider ${i === step ? "text-primary" : "text-muted-foreground"}`}>{s}</span>
            </div>
          ))}
        </div>

        <Card className="bg-card/50 border-white/10 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="text-2xl font-bold">{STEPS[step]}</CardTitle>
            <CardDescription>
              {step === 0 && "Enter your physical stats."}
              {step === 1 && "What are you training for?"}
              {step === 2 && "Tell us about your lifestyle."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                <AnimatePresence mode="wait">
                  {step === 0 && (
                    <motion.div key="step0" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="heightCm" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Height (cm)</FormLabel>
                            <FormControl><Input type="number" className="bg-black/50 font-mono text-lg" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <FormField control={form.control} name="weightKg" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Weight (kg)</FormLabel>
                            <FormControl><Input type="number" className="bg-black/50 font-mono text-lg" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      </div>
                      <div className="grid grid-cols-2 gap-4 items-end">
                        <FormField control={form.control} name="age" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Age</FormLabel>
                            <FormControl><Input type="number" className="bg-black/50 font-mono text-lg" {...field} /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <div className="bg-black/50 p-3 rounded-md border border-white/10 flex flex-col justify-center h-[52px]">
                          <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Est. BMI</span>
                          <span className="font-mono text-primary font-bold">{bmi}</span>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {step === 1 && (
                    <motion.div key="step1" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                      <FormField control={form.control} name="goal" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Primary Objective</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger className="bg-black/50 font-semibold tracking-wide">
                                <SelectValue placeholder="Select a goal" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="fat_loss">SHRED / FAT LOSS</SelectItem>
                              <SelectItem value="muscle_gain">BULK / MUSCLE GAIN</SelectItem>
                              <SelectItem value="general">CONDITIONING / GENERAL</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="experienceLevel" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Experience Level</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger className="bg-black/50">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="beginner">Beginner</SelectItem>
                              <SelectItem value="intermediate">Intermediate</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </motion.div>
                  )}

                  {step === 2 && (
                    <motion.div key="step2" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="space-y-4">
                      <FormField control={form.control} name="activityLevel" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Activity Level</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger className="bg-black/50">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="low">Low — mostly sedentary</SelectItem>
                              <SelectItem value="medium">Medium — light daily movement</SelectItem>
                              <SelectItem value="high">High — very active daily</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="sleepHours" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Sleep per night (hours)</FormLabel>
                          <FormControl><Input type="number" step="0.5" className="bg-black/50 font-mono" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control} name="hungerLevel" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Typical Hunger Level</FormLabel>
                          <Select onValueChange={field.onChange} defaultValue={field.value}>
                            <FormControl>
                              <SelectTrigger className="bg-black/50">
                                <SelectValue />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="low">Low</SelectItem>
                              <SelectItem value="medium">Medium</SelectItem>
                              <SelectItem value="high">High</SelectItem>
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Navigation */}
                <div className="flex gap-3 pt-2">
                  {step > 0 && (
                    <Button type="button" variant="outline" className="flex-1 h-12" onClick={() => setStep((s) => s - 1)}>
                      <ChevronLeft className="w-4 h-4 mr-1" /> Back
                    </Button>
                  )}
                  {step < STEPS.length - 1 ? (
                    <Button type="button" className="flex-1 h-12 font-bold uppercase tracking-widest" onClick={next}>
                      Next <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  ) : (
                    <Button type="submit" className="flex-1 h-12 font-black uppercase tracking-widest" disabled={createProfile.isPending}>
                      {createProfile.isPending ? "Saving..." : "Launch"}
                    </Button>
                  )}
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
